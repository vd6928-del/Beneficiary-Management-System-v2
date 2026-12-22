/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Beneficiary,
  Form1CRAActivity,
  Form2TrainingMeeting,
  Form3HealthNutrition,
  Form4Convergence,
  Form5SprinklerActivity,
  Form8CropDemoRecord,
  Form9WaterBudgetRecord,
  Form10NetPlanRecord,
  Form11RainfallRecord,
  Form12DugwellRecord,
  Form13CropCuttingRecord,
  WaterStorageStructureRecord,
  SwcWorkRecord,
  KharifCropSurveyRecord,
  RabiCropSurveyRecord,
  ZaidCropSurveyRecord,
  LandRecord,
  FinanceGrantRecord,
  FinanceBudgetRecord,
  FinanceExpenseRecord,
  FinanceMasterRecord,
  FinanceBeneficiaryAccountRecord,
  FinanceVendorAccountRecord,
  FinanceWorkOrderRecord,
  FinancePurchaseOrderRecord,
  CostCategoryRecord,
  CostCentreRecord,
  InventoryGodownRecord,
  InventoryItemRecord,
  InventoryStockEntryRecord,
  InventoryTransferRecord,
  InventoryAllocationRecord,
  type CustomForm,
  type ModuleKey,
  type ProjectLocation,
  type ProjectRecord,
  type ProjectTeamMember,
} from './types';
import {
  downloadCSV,
  SEED_BENEFICIARIES,
  SEED_CRA_ACTIVITIES,
  SEED_TRAININGS,
  SEED_HEALTH_NUTRITION,
  SEED_CONVERGENCE,
  SEED_SPRINKLER,
} from './utils';
import { useAuth } from './contexts/AuthContext';
import { usePortalConfig } from './contexts/PortalConfigContext';
import { useToast } from './contexts/ToastContext';
import { useUiConfig } from './contexts/UiConfigContext';
import { useDynamicUiDomSync } from './hooks/useDynamicUiDomSync';
import {
  createModuleRecord,
  deleteModuleRecord,
  fetchModuleRecords,
  getAllModuleDataForUser,
  receivePurchaseOrderGrn,
  seedAllModuleData,
  subscribeAllModuleDataForUser,
  updateModuleRecord,
} from './db/records';
import { listCustomFormsWithCounts, subscribeCustomForms } from './db/customForms';
import { listProjectsBundle } from './db/projects';
import { recordAuditLog, resolveTenantAdminUid } from './db/users';
import { formatApiUserMessage } from './lib/firebase';
import {
  createBeneficiaryFamilyBatchViaApi,
  createBeneficiaryViaApi,
  deleteBeneficiaryViaApi,
  fetchBeneficiariesFromApi,
  syncBackendAuth,
  updateBeneficiaryViaApi,
} from './services/beneficiaryApi';
import { resolveBeneficiaryFamilyUniqueId } from './lib/beneficiaryId';
import {
  buildFullFirestoreBackup,
  detectUnsyncedLocalStorageEntries,
  dismissLocalStorageSyncBanner,
  syncLocalStorageEntriesToFirestore,
  type LocalStorageScanResult,
} from './services/localStorageSync';
import {
  buildFilterOptions,
  computeFilteredAnalytics,
  createOrgMatchContext,
  EMPTY_GEO_PROJECT_FILTERS,
  recordMatchesOrganization,
  type FormSelectionKey,
  type GeoProjectFilters,
} from './utils/analytics';
import {
  MODULE_TO_FORM_KEY,
  canAccessForm,
  canEditForm,
  canEditRecordForProfile,
  getEffectivePermissions,
  getRoleMetadata,
  isViewOnlyProfile,
  resolveEffectiveProfileForScope,
} from './lib/roles';
import {
  CRA_THEME_LABEL,
  CROP_ROTATION_FORM_KEY,
  DYNAMIC_CONSOLE_THEMES,
  MIXED_INTERCROPPING_FORM_KEY,
  MIXED_INTERCROPPING_FORM_LABEL,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
  SOIL_HEALTH_CARD_FORM_KEY,
  SOIL_HEALTH_CARD_FORM_LABEL,
} from './data/dynamicFormConsole';

function resolveCraSubFormKeyFromRecord(rec: any): string {
  const fd = rec?.formData as { relatedFormKey?: string } | undefined;
  if (fd?.relatedFormKey) return `cra:${fd.relatedFormKey}`;
  if (rec?.activityName === SOIL_HEALTH_CARD_FORM_LABEL) {
    return `cra:${SOIL_HEALTH_CARD_FORM_KEY}`;
  }
  if (rec?.activityName === MIXED_INTERCROPPING_FORM_LABEL) {
    return `cra:${MIXED_INTERCROPPING_FORM_KEY}`;
  }
  if (rec?.activityName === ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL) {
    return `cra:${ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY}`;
  }
  return `cra:${CROP_ROTATION_FORM_KEY}`;
}

// Components
import DashboardOverview from './components/DashboardOverview';
import MyDashboard from './components/MyDashboard';
import AllFormsTableView from './components/AllFormsTableView';
import CoreSystemsFilterAndToggleBar from './components/CoreSystemsFilterAndToggleBar';
import AnalyticsRightSidebar from './components/AnalyticsRightSidebar';
import BeneficiaryMaster from './components/BeneficiaryMaster';
import CRAActivities from './components/CRAActivities';
import TrainingsMeetings from './components/TrainingsMeetings';
import HealthNutrition from './components/HealthNutrition';
import Convergence from './components/Convergence';
import SprinklerActivities from './components/SprinklerActivities';
import CropDemoRegister from './components/CropDemoRegister';
import WaterBudgetForm from './components/WaterBudgetForm';
import { WB_TEXT, useWaterBudgetLang } from './lib/waterBudgetI18n';
import NetPlanForm from './components/NetPlanForm';
import { NP_TEXT, useNetPlanLang } from './lib/netPlanI18n';
import RainfallLogForm from './components/RainfallLogForm';
import DugwellMonitoringForm from './components/DugwellMonitoringForm';
import WaterStorageStructureForm from './components/WaterStorageStructureForm';
import SwcWorkForm from './components/SwcWorkForm';
import CropCuttingForm from './components/CropCuttingForm';
import KharifCropSurveyForm from './components/KharifCropSurveyForm';
import RabiCropSurveyForm from './components/RabiCropSurveyForm';
import ZaidCropSurveyForm from './components/ZaidCropSurveyForm';
import LandRecordsForm from './components/LandRecordsForm';
import FinanceManagementModule from './components/FinanceManagementModule';
import FinanceHeadActivityMaster from './components/FinanceHeadActivityMaster';
import FinanceBeneficiaryAccountForm from './components/FinanceBeneficiaryAccountForm';
import FinanceVendorAccountForm from './components/FinanceVendorAccountForm';
import FinanceWorkOrderBook from './components/FinanceWorkOrderBook';
import FinancePurchaseOrderBook from './components/FinancePurchaseOrderBook';
import CostCategoryCentreMaster from './components/CostCategoryCentreMaster';
import InventoryGodownMaster from './components/inventory/InventoryGodownMaster';
import InventoryItemStockInward from './components/inventory/InventoryItemStockInward';
import InventoryTransferShifting from './components/inventory/InventoryTransferShifting';
import InventoryAllocationForm from './components/inventory/InventoryAllocationForm';
import InventoryLedgerReports from './components/inventory/InventoryLedgerReports';
import LoginScreen from './components/LoginScreen';
import SecurityAccessPanel from './components/SecurityAccessPanel';
import OwnerPanel from './components/OwnerPanel';
import ProjectManagement from './components/ProjectManagement';
import TempFormBuilder from './components/TempFormBuilder';
import PortalTopBanner from './components/PortalTopBanner';
import LocationDirectory from './components/LocationDirectory';
import type { CategorizableFormItem } from './components/SidebarCategoryDropdown';

// Icons
import {
  LayoutDashboard,
  Leaf,
  Users,
  Sprout,
  Users2,
  Heart,
  Network,
  Droplets,
  FolderDown,
  Shield,
  LogOut,
  AlertCircle,
  X,
  MapPin,
  MapPinned,
  FolderKanban,
  FilePlus2,
  ChevronRight,
  ClipboardList,
  Plus,
  FileText,
  FileSpreadsheet,
  Wheat,
  Waves,
  Map as MapIcon,
  RefreshCw,
  UploadCloud,
  Table2,
  PanelRightOpen,
  PanelRightClose,
  Eye,
  EyeOff,
  CloudRain,
  Gauge,
  Scissors,
  Archive,
  Building2,
  ArrowLeftRight,
  UserPlus,
  Layers,
  Wallet,
  Landmark,
  PieChart,
  Receipt,
  FolderTree,
  CreditCard,
  Store,
  BarChart3,
  GitBranch,
  Warehouse,
  Package,
  HandHeart,
  ShoppingCart,
} from 'lucide-react';

type ActiveTab =
  | 'ownerPanel'
  | 'myDashboard'
  | 'dashboard'
  | 'directory'
  | 'landRecords'
  | 'locationDirectory'
  | 'allRecords'
  | 'projects'
  | 'tempForms'
  | 'cra'
  | 'trainings'
  | 'nutrition'
  | 'convergence'
  | 'sprinkler'
  | 'cropDemo'
  | 'waterBudget'
  | 'netPlan'
  | 'rainfall'
  | 'dugwell'
  | 'waterStorageStructure'
  | 'swcWork'
  | 'cropCutting'
  | 'kharifCropSurvey'
  | 'rabiCropSurvey'
  | 'zaidCropSurvey'
  | 'financeGrants'
  | 'financeMasters'
  | 'financeBudgets'
  | 'financeExpenses'
  | 'financeBeneficiaryAccounts'
  | 'financeVendorAccounts'
  | 'financeCostCentres'
  | 'financeWorkOrders'
  | 'financePurchaseOrders'
  | 'inventoryGodowns'
  | 'inventoryCatalog'
  | 'inventoryTransfers'
  | 'inventoryAllocations'
  | 'inventoryReports'
  | 'security'
  | 'userDirectory';

export default function App() {
  const {
    firebaseUser,
    profile: rawProfile,
    roleMeta: rawRoleMeta,
    permissions: rawPermissions,
    isAppOwner,
    assignedInvitation,
    pendingRoleChoice,
    switchingAccountMode,
    loading: authLoading,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmailPassword,
    registerWithEmailPassword,
    chooseAssignedRole,
    chooseOwnAdminAccount,
    switchAccountMode,
    logout,
  } = useAuth();
  const {
    organizations,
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
  } = usePortalConfig();
  const { uiConfig, isFormHiddenForUser, getFormDisabledState } = useUiConfig();
  const [waterBudgetLang] = useWaterBudgetLang();
  const [netPlanLang] = useNetPlanLang();

  const { profile, activeScopedAssignment } = useMemo(
    () =>
      resolveEffectiveProfileForScope(
        rawProfile,
        activeOrganizationId,
        activeProjectId
      ),
    [rawProfile, activeOrganizationId, activeProjectId]
  );
  const roleMeta = useMemo(
    () => (profile ? getRoleMetadata(profile.role) : rawRoleMeta),
    [profile, rawRoleMeta]
  );
  const permissions = useMemo(
    () => (profile ? getEffectivePermissions(profile) : rawPermissions),
    [profile, rawPermissions]
  );

  const singleLockedOrgId =
    userAssignedOrganizationIds && userAssignedOrganizationIds.length === 1
      ? userAssignedOrganizationIds[0]
      : null;
  const tenantAdminUid = profile ? resolveTenantAdminUid(profile) : '';

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [craRequestedSelection, setCraRequestedSelection] = useState<{
    theme: string;
    formKey: string;
    token: number;
  } | null>(null);
  const [activeCraSelection, setActiveCraSelection] = useState<{
    theme: string;
    formKey: string;
  } | null>(null);
  const [linkedProjectFocus, setLinkedProjectFocus] = useState<{
    orgId?: string;
    projectId?: string;
  }>({});
  const [linkedSecurityFilter, setLinkedSecurityFilter] = useState<{
    orgId?: string;
    projectId?: string;
  }>({});

  const handleNavigateToProjects = useCallback(
    (orgId?: string, projectId?: string) => {
      setLinkedProjectFocus({ orgId: orgId || 'ALL', projectId });
      setActiveTab('projects');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleNavigateToSecurity = useCallback(
    (orgId?: string, projectId?: string) => {
      setLinkedSecurityFilter({ orgId: orgId || 'ALL', projectId: projectId || 'ALL' });
      setActiveTab('security');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleNavigateToUserDirectory = useCallback(
    (orgId?: string, projectId?: string) => {
      setLinkedSecurityFilter({ orgId: orgId || 'ALL', projectId: projectId || 'ALL' });
      setActiveTab('userDirectory');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  // Core Domain States (Loaded from authenticated Cloud Run PostgreSQL API)
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [landRecords, setLandRecords] = useState<LandRecord[]>([]);
  const [activities, setActivities] = useState<Form1CRAActivity[]>([]);
  const [trainings, setTrainings] = useState<Form2TrainingMeeting[]>([]);
  const [nutritionLogs, setNutritionLogs] = useState<Form3HealthNutrition[]>([]);
  const [convergences, setConvergences] = useState<Form4Convergence[]>([]);
  const [sprinklers, setSprinklers] = useState<Form5SprinklerActivity[]>([]);
  const [cropDemoRecords, setCropDemoRecords] = useState<Form8CropDemoRecord[]>([]);
  const [waterBudgets, setWaterBudgets] = useState<Form9WaterBudgetRecord[]>([]);
  const [netPlans, setNetPlans] = useState<Form10NetPlanRecord[]>([]);
  const [rainfallLogs, setRainfallLogs] = useState<Form11RainfallRecord[]>([]);
  const [dugwellLogs, setDugwellLogs] = useState<Form12DugwellRecord[]>([]);
  const [waterStorageStructures, setWaterStorageStructures] = useState<WaterStorageStructureRecord[]>([]);
  const [swcWorks, setSwcWorks] = useState<SwcWorkRecord[]>([]);
  const [cropCuttingLogs, setCropCuttingLogs] = useState<Form13CropCuttingRecord[]>([]);
  const [kharifCropSurveys, setKharifCropSurveys] = useState<KharifCropSurveyRecord[]>([]);
  const [rabiCropSurveys, setRabiCropSurveys] = useState<RabiCropSurveyRecord[]>([]);
  const [zaidCropSurveys, setZaidCropSurveys] = useState<ZaidCropSurveyRecord[]>([]);
  const [financeGrants, setFinanceGrants] = useState<FinanceGrantRecord[]>([]);
  const [financeBudgets, setFinanceBudgets] = useState<FinanceBudgetRecord[]>([]);
  const [financeExpenses, setFinanceExpenses] = useState<FinanceExpenseRecord[]>([]);
  const [financeMasters, setFinanceMasters] = useState<FinanceMasterRecord[]>([]);
  const [financeBeneficiaryAccounts, setFinanceBeneficiaryAccounts] = useState<
    FinanceBeneficiaryAccountRecord[]
  >([]);
  const [financeVendorAccounts, setFinanceVendorAccounts] = useState<
    FinanceVendorAccountRecord[]
  >([]);
  const [financeWorkOrders, setFinanceWorkOrders] = useState<FinanceWorkOrderRecord[]>([]);
  const [financePurchaseOrders, setFinancePurchaseOrders] = useState<
    FinancePurchaseOrderRecord[]
  >([]);
  const [costCategories, setCostCategories] = useState<CostCategoryRecord[]>([]);
  const [costCentres, setCostCentres] = useState<CostCentreRecord[]>([]);
  const [inventoryGodowns, setInventoryGodowns] = useState<InventoryGodownRecord[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemRecord[]>([]);
  const [inventoryStockEntries, setInventoryStockEntries] = useState<
    InventoryStockEntryRecord[]
  >([]);
  const [inventoryTransfers, setInventoryTransfers] = useState<
    InventoryTransferRecord[]
  >([]);
  const [inventoryAllocations, setInventoryAllocations] = useState<
    InventoryAllocationRecord[]
  >([]);

  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [moduleErrors, setModuleErrors] = useState<Partial<Record<ModuleKey, string>>>({});
  const [savingRecord, setSavingRecord] = useState<boolean>(false);
  const [backingUp, setBackingUp] = useState<boolean>(false);
  const [localScan, setLocalScan] = useState<LocalStorageScanResult | null>(null);
  const [syncingLocal, setSyncingLocal] = useState<boolean>(false);
  const { showToast } = useToast();
  const [ownAdminModalOpen, setOwnAdminModalOpen] = useState(false);
  const [ownAdminFullName, setOwnAdminFullName] = useState('');
  const [ownAdminMobileNo, setOwnAdminMobileNo] = useState('');
  const [ownAdminStateName, setOwnAdminStateName] = useState('');

  // Sidebar Navigation Right-Side Flyout State
  type SidebarFlyoutKey =
    | 'baseline'
    | 'core'
    | 'predefined'
    | 'finance'
    | 'inventory'
    | 'temporary';
  const [activeSidebarFlyout, setActiveSidebarFlyout] = useState<SidebarFlyoutKey | null>(null);
  const [sidebarFlyoutPos, setSidebarFlyoutPos] = useState<{ top: number; left: number }>({
    top: 80,
    left: 262,
  });
  const sidebarAsideRef = useRef<HTMLElement | null>(null);
  const sidebarNavRef = useRef<HTMLElement | null>(null);
  const sidebarFlyoutRef = useRef<HTMLDivElement | null>(null);
  const sidebarCategoryTriggerRefs = useRef<Record<SidebarFlyoutKey, HTMLButtonElement | null>>({
    baseline: null,
    core: null,
    predefined: null,
    finance: null,
    inventory: null,
    temporary: null,
  });
  const [sidebarTempForms, setSidebarTempForms] = useState<CustomForm[]>([]);
  const [selectedTempFormId, setSelectedTempFormId] = useState<string | null>(null);
  const [tempFormInitialMode, setTempFormInitialMode] = useState<
    'list' | 'archived' | 'design' | 'fill' | 'import'
  >('list');
  const [tempFormNavKey, setTempFormNavKey] = useState<number>(0);

  // Projects / Locations & Analytics Right Sidebar + All Forms Tabular Explorer State
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [projectLocations, setProjectLocations] = useState<ProjectLocation[]>([]);
  const [projectTeamMembers, setProjectTeamMembers] = useState<ProjectTeamMember[]>([]);
  const [geoFilters, setGeoFilters] = useState<GeoProjectFilters>(() => ({
    ...EMPTY_GEO_PROJECT_FILTERS,
    organization: activeOrganizationId || 'ALL',
    project: activeProjectId || 'ALL',
  }));
  const [selectedTableForm, setSelectedTableForm] = useState<FormSelectionKey>('all');
  const [rightSidebarOpen, setRightSidebarOpen] = useState<boolean>(false);
  const [pendingEdit, setPendingEdit] = useState<{ tab: ActiveTab; record: any } | null>(null);

  // Keep geoFilters.organization & geoFilters.project synchronized with global workspace scope
  useEffect(() => {
    setGeoFilters((prev) => {
      const orgChanged = prev.organization !== activeOrganizationId;
      const isNameProjUnderAll = prev.project.startsWith('name:') && activeProjectId === 'ALL';
      const projChanged = !isNameProjUnderAll && prev.project !== activeProjectId;
      if (!orgChanged && !projChanged) return prev;
      if (orgChanged) {
        return {
          ...EMPTY_GEO_PROJECT_FILTERS,
          organization: activeOrganizationId,
          project: activeProjectId,
        };
      }
      return {
        ...prev,
        project: activeProjectId,
      };
    });
  }, [activeOrganizationId, activeProjectId]);

  const handleChangeGeoFilters = useCallback(
    (next: GeoProjectFilters) => {
      const targetOrg = isOrganizationLocked ? activeOrganizationId : next.organization || 'ALL';
      if (!isOrganizationLocked && targetOrg !== activeOrganizationId) {
        setActiveOrganizationId(targetOrg);
      }
      const targetProject = isProjectLocked ? activeProjectId : next.project || 'ALL';
      if (!isProjectLocked && targetProject !== activeProjectId && !targetProject.startsWith('name:')) {
        setActiveProjectId(targetProject);
      }
      setGeoFilters({
        ...next,
        organization: targetOrg,
        project: targetProject,
      });
    },
    [
      isOrganizationLocked,
      activeOrganizationId,
      setActiveOrganizationId,
      isProjectLocked,
      activeProjectId,
      setActiveProjectId,
    ]
  );

  const handleResetGeoFilters = useCallback(() => {
    const nextOrg = isOrganizationLocked ? activeOrganizationId : 'ALL';
    if (!isOrganizationLocked && activeOrganizationId !== 'ALL') {
      setActiveOrganizationId('ALL');
    }
    const nextProj = isProjectLocked ? activeProjectId : 'ALL';
    if (!isProjectLocked && activeProjectId !== 'ALL') {
      setActiveProjectId('ALL');
    }
    setGeoFilters({
      ...EMPTY_GEO_PROJECT_FILTERS,
      organization: nextOrg,
      project: nextProj,
    });
  }, [
    isOrganizationLocked,
    activeOrganizationId,
    setActiveOrganizationId,
    isProjectLocked,
    activeProjectId,
    setActiveProjectId,
  ]);
  const [hideFormSummaryTable, setHideFormSummaryTable] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cra_hide_form_summary_table') === 'true';
    } catch {
      return false;
    }
  });
  const [hideEntryForm, setHideEntryForm] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cra_hide_entry_form') === 'true';
    } catch {
      return false;
    }
  });

  const showEntryForm = useCallback(() => {
    setHideEntryForm(false);
    try {
      localStorage.setItem('cra_hide_entry_form', 'false');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleFormSummaryTable = useCallback(() => {
    setHideFormSummaryTable((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cra_hide_form_summary_table', String(next));
      } catch {
        // Ignore storage quota / privacy mode errors
      }
      if (next) {
        setHideEntryForm(false);
        try {
          localStorage.setItem('cra_hide_entry_form', 'false');
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  }, []);

  const toggleEntryForm = useCallback(() => {
    setHideEntryForm((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cra_hide_entry_form', String(next));
      } catch {
        // Ignore storage quota / privacy mode errors
      }
      if (next) {
        setHideFormSummaryTable(false);
        try {
          localStorage.setItem('cra_hide_form_summary_table', 'false');
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  }, []);

  const showNotice = useCallback(
    (type: 'success' | 'error', message: string) => {
      showToast(type, message);
    },
    [showToast]
  );

  const activeFormKeyForUi =
    activeTab === 'cra'
      ? `cra:${activeCraSelection?.formKey || CROP_ROTATION_FORM_KEY}`
      : activeTab;
  const ownerDisabledState = getFormDisabledState(activeFormKeyForUi, isAppOwner);

  useDynamicUiDomSync({
    activeFormKey: activeFormKeyForUi,
    uiConfig,
    isOwnerDisabled: ownerDisabledState.disabled,
    disabledMessage: ownerDisabledState.message,
    onValidationError: (msg) => showNotice('error', msg),
  });

  const applyServerPayload = useCallback((data: any, includeBeneficiaries = false) => {
    if (includeBeneficiaries) {
      setBeneficiaries(Array.isArray(data?.beneficiaries) ? data.beneficiaries : []);
    }
    setLandRecords(Array.isArray(data?.landRecords) ? data.landRecords : []);
    setActivities(Array.isArray(data?.activities) ? data.activities : []);
    setTrainings(Array.isArray(data?.trainings) ? data.trainings : []);
    setNutritionLogs(Array.isArray(data?.nutritionLogs) ? data.nutritionLogs : []);
    setConvergences(Array.isArray(data?.convergences) ? data.convergences : []);
    setSprinklers(Array.isArray(data?.sprinklers) ? data.sprinklers : []);
    setCropDemoRecords(Array.isArray(data?.cropDemoRecords) ? data.cropDemoRecords : []);
    setWaterBudgets(Array.isArray(data?.waterBudgets) ? data.waterBudgets : []);
    setNetPlans(Array.isArray(data?.netPlans) ? data.netPlans : []);
    setRainfallLogs(Array.isArray(data?.rainfallLogs) ? data.rainfallLogs : []);
    setDugwellLogs(Array.isArray(data?.dugwellLogs) ? data.dugwellLogs : []);
    setWaterStorageStructures(Array.isArray(data?.waterStorageStructures) ? data.waterStorageStructures : []);
    setSwcWorks(Array.isArray(data?.swcWorks) ? data.swcWorks : []);
    setCropCuttingLogs(Array.isArray(data?.cropCuttingLogs) ? data.cropCuttingLogs : []);
    setKharifCropSurveys(Array.isArray(data?.kharifCropSurveys) ? data.kharifCropSurveys : []);
    setRabiCropSurveys(Array.isArray(data?.rabiCropSurveys) ? data.rabiCropSurveys : []);
    setZaidCropSurveys(Array.isArray(data?.zaidCropSurveys) ? data.zaidCropSurveys : []);
    setFinanceGrants(Array.isArray(data?.financeGrants) ? data.financeGrants : []);
    setFinanceBudgets(Array.isArray(data?.financeBudgets) ? data.financeBudgets : []);
    setFinanceExpenses(Array.isArray(data?.financeExpenses) ? data.financeExpenses : []);
    setFinanceMasters(Array.isArray(data?.financeMasters) ? data.financeMasters : []);
    setFinanceBeneficiaryAccounts(
      Array.isArray(data?.financeBeneficiaryAccounts) ? data.financeBeneficiaryAccounts : []
    );
    setFinanceVendorAccounts(
      Array.isArray(data?.financeVendorAccounts) ? data.financeVendorAccounts : []
    );
    setFinanceWorkOrders(
      Array.isArray(data?.financeWorkOrders) ? data.financeWorkOrders : []
    );
    setFinancePurchaseOrders(
      Array.isArray(data?.financePurchaseOrders) ? data.financePurchaseOrders : []
    );
    setCostCategories(Array.isArray(data?.costCategories) ? data.costCategories : []);
    setCostCentres(Array.isArray(data?.costCentres) ? data.costCentres : []);
    setInventoryGodowns(Array.isArray(data?.inventoryGodowns) ? data.inventoryGodowns : []);
    setInventoryItems(Array.isArray(data?.inventoryItems) ? data.inventoryItems : []);
    setInventoryStockEntries(
      Array.isArray(data?.inventoryStockEntries) ? data.inventoryStockEntries : []
    );
    setInventoryTransfers(
      Array.isArray(data?.inventoryTransfers) ? data.inventoryTransfers : []
    );
    setInventoryAllocations(
      Array.isArray(data?.inventoryAllocations) ? data.inventoryAllocations : []
    );
  }, []);

  const loadBeneficiariesFromBackend = useCallback(async () => {
    try {
      await syncBackendAuth();
      const rows = await fetchBeneficiariesFromApi();
      setBeneficiaries(rows);
      setModuleErrors((prev) => {
        if (!prev.beneficiaries) return prev;
        const copy = { ...prev };
        delete copy.beneficiaries;
        return copy;
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to load beneficiaries from the backend API right now.';
      console.error('Failed to load beneficiaries from Cloud Run backend API:', err);
      setModuleErrors((prev) => ({ ...prev, beneficiaries: msg }));
    }
  }, []);

  const loadMasterData = useCallback(async () => {
    if (!profile) return;
    setDataLoading(true);
    setDataError(null);
    try {
      const [data] = await Promise.all([
        getAllModuleDataForUser(profile, { excludeModules: ['beneficiaries'] }),
        loadBeneficiariesFromBackend(),
      ]);
      applyServerPayload(data, false);
      const nextErrors: Partial<Record<ModuleKey, string>> = {};
      if (data._errors) {
        for (const [mod, err] of Object.entries(data._errors)) {
          if (mod === 'beneficiaries') continue;
          nextErrors[mod as ModuleKey] = formatApiUserMessage(
            err,
            'Unable to load records from Cloud Database right now.'
          );
        }
      }
      setModuleErrors((prev) => ({
        ...(prev.beneficiaries ? { beneficiaries: prev.beneficiaries } : {}),
        ...nextErrors,
      }));
    } catch (err: unknown) {
      console.error('Failed to fetch records:', err);
      const msg = formatApiUserMessage(
        err,
        'Unable to load records right now. Please retry.'
      );
      setDataError(msg);
      showNotice('error', msg);
    } finally {
      setDataLoading(false);
    }
  }, [profile, applyServerPayload, loadBeneficiariesFromBackend, showNotice]);

  const loadSidebarTempForms = useCallback(async () => {
    if (!profile) {
      setSidebarTempForms([]);
      return;
    }
    try {
      const includeInactive =
        profile.role === 'admin' ||
        profile.role === 'project_manager' ||
        profile.role === 'state_incharge';
      // Field Workers in an organization/project can view all project submissions
      const onlyOwnUid =
        profile.role === 'field_worker' &&
        !userAssignedProjectIds &&
        (!userAssignedOrganizationIds || userAssignedOrganizationIds.length === 0)
          ? profile.uid
          : undefined;
      const list = await listCustomFormsWithCounts(
        includeInactive,
        onlyOwnUid,
        userAssignedOrganizationIds,
        userAssignedProjectIds,
        tenantAdminUid
      );
      setSidebarTempForms(Array.isArray(list) ? list : []);
    } catch {
      // Non-blocking sidebar list refresh
    }
  }, [profile, userAssignedOrganizationIds, userAssignedProjectIds, tenantAdminUid]);

  const loadProjectsAndLocations = useCallback(async () => {
    if (!profile) {
      setProjects([]);
      setProjectLocations([]);
      setProjectTeamMembers([]);
      return;
    }
    try {
      const includeTeam =
        profile.role === 'admin' ||
        profile.role === 'project_manager' ||
        profile.role === 'state_incharge';
      const bundle = await listProjectsBundle(
        includeTeam,
        userAssignedOrganizationIds,
        userAssignedProjectIds,
        tenantAdminUid
      );
      setProjects(Array.isArray(bundle.projects) ? bundle.projects : []);
      setProjectLocations(Array.isArray(bundle.locations) ? bundle.locations : []);
      setProjectTeamMembers(Array.isArray(bundle.teamMembers) ? bundle.teamMembers : []);
    } catch {
      // Non-blocking project filter metadata load
    }
  }, [profile, userAssignedOrganizationIds, userAssignedProjectIds, tenantAdminUid]);

  useEffect(() => {
    if (!profile) {
      applyServerPayload({}, true);
      setSidebarTempForms([]);
      setProjects([]);
      setProjectLocations([]);
      setProjectTeamMembers([]);
      setLocalScan(null);
      return;
    }

    void loadProjectsAndLocations();
    void loadBeneficiariesFromBackend();

    setDataLoading(true);
    setDataError(null);
    setModuleErrors({});

    let lastLoggedBatchErrMsg = '';
    const handleModuleUpdate = (mod: ModuleKey, records: any[]) => {
      lastLoggedBatchErrMsg = '';
      setModuleErrors((prev) => {
        if (!prev[mod]) return prev;
        const copy = { ...prev };
        delete copy[mod];
        return copy;
      });
      switch (mod) {
        case 'beneficiaries':
          break;
        case 'landRecords':
          setLandRecords(records);
          break;
        case 'activities':
          setActivities(records);
          break;
        case 'trainings':
          setTrainings(records);
          break;
        case 'nutritionLogs':
          setNutritionLogs(records);
          break;
        case 'convergences':
          setConvergences(records);
          break;
        case 'sprinklers':
          setSprinklers(records);
          break;
        case 'cropDemoRecords':
          setCropDemoRecords(records);
          break;
        case 'waterBudgets':
          setWaterBudgets(records);
          break;
        case 'netPlans':
          setNetPlans(records);
          break;
        case 'rainfallLogs':
          setRainfallLogs(records);
          break;
        case 'dugwellLogs':
          setDugwellLogs(records);
          break;
        case 'waterStorageStructures':
          setWaterStorageStructures(records);
          break;
        case 'swcWorks':
          setSwcWorks(records);
          break;
        case 'cropCuttingLogs':
          setCropCuttingLogs(records);
          break;
        case 'kharifCropSurveys':
          setKharifCropSurveys(records);
          break;
        case 'rabiCropSurveys':
          setRabiCropSurveys(records);
          break;
        case 'zaidCropSurveys':
          setZaidCropSurveys(records);
          break;
        case 'financeGrants':
          setFinanceGrants(records);
          break;
        case 'financeBudgets':
          setFinanceBudgets(records);
          break;
        case 'financeExpenses':
          setFinanceExpenses(records);
          break;
        case 'financeMasters':
          setFinanceMasters(records);
          break;
        case 'financeBeneficiaryAccounts':
          setFinanceBeneficiaryAccounts(records);
          break;
        case 'financeVendorAccounts':
          setFinanceVendorAccounts(records);
          break;
        case 'financeWorkOrders':
          setFinanceWorkOrders(records);
          break;
        case 'financePurchaseOrders':
          setFinancePurchaseOrders(records);
          break;
        case 'costCategories':
          setCostCategories(records);
          break;
        case 'costCentres':
          setCostCentres(records);
          break;
        case 'inventoryGodowns':
          setInventoryGodowns(records);
          break;
        case 'inventoryItems':
          setInventoryItems(records);
          break;
        case 'inventoryStockEntries':
          setInventoryStockEntries(records);
          break;
        case 'inventoryTransfers':
          setInventoryTransfers(records);
          break;
        case 'inventoryAllocations':
          setInventoryAllocations(records);
          break;
      }
    };

    const unsubModules = subscribeAllModuleDataForUser(
      profile,
      handleModuleUpdate,
      {
        excludeModules: ['beneficiaries'],
        onInitialSyncComplete: () => {
          setDataLoading(false);
        },
        onError: (mod, err) => {
          const msg = formatApiUserMessage(
            err,
            'Unable to sync records from Cloud Database right now. Please retry.'
          );
          const rawMsg = err instanceof Error ? err.message : String(err || '');
          const isPermissionDenied =
            String((err as any)?.code || '').includes('permission-denied') ||
            msg.toLowerCase().includes('permission denied');
          const isTransientNetworkErr =
            rawMsg.includes('Failed to fetch') ||
            rawMsg.includes('Unable to reach the backend API');
          if (isPermissionDenied) {
            console.warn(`Access notice for ${mod}:`, msg);
          } else if (isTransientNetworkErr) {
            if (msg !== lastLoggedBatchErrMsg) {
              lastLoggedBatchErrMsg = msg;
              console.warn(`Cloud Database sync temporarily interrupted (${mod}):`, msg);
            }
          } else if (msg !== lastLoggedBatchErrMsg) {
            lastLoggedBatchErrMsg = msg;
            console.error(`Live Cloud Database sync failed (${mod}):`, err);
          }
          setModuleErrors((prev) => ({ ...prev, [mod]: msg }));
          setDataLoading(false);
        },
      }
    );

    const includeInactive =
      profile.role === 'admin' ||
      profile.role === 'project_manager' ||
      profile.role === 'state_incharge';
    const unsubTempForms = subscribeCustomForms(
      includeInactive,
      (formsList) => setSidebarTempForms(formsList),
      () => {
        // Non-blocking sidebar listener error
      },
      userAssignedOrganizationIds,
      userAssignedProjectIds,
      tenantAdminUid
    );

    const detected = detectUnsyncedLocalStorageEntries();
    setLocalScan(detected.totalRecords > 0 ? detected : null);

    return () => {
      unsubModules();
      unsubTempForms();
    };
  }, [
    profile,
    userAssignedOrganizationIds,
    userAssignedProjectIds,
    tenantAdminUid,
    applyServerPayload,
    loadProjectsAndLocations,
    loadBeneficiariesFromBackend,
  ]);

  // Strict Organization & Project Isolation Context: keeps every organization and project's records completely separate
  const orgMatchCtx = useMemo(
    () => createOrgMatchContext(activeOrganizationId, organizations, projects),
    [activeOrganizationId, organizations, projects]
  );

  const selectedHeaderProjectId = useMemo<string | null>(() => {
    if (!geoFilters.project || geoFilters.project === 'ALL') return null;
    if (geoFilters.project.startsWith('name:')) {
      const targetName = geoFilters.project.slice(5).trim().toLowerCase();
      return projects.find((p) => p.name.trim().toLowerCase() === targetName)?.id || null;
    }
    return projects.some((p) => p.id === geoFilters.project) ? geoFilters.project : null;
  }, [geoFilters.project, projects]);

  const selectedProjectObj = useMemo(
    () =>
      selectedHeaderProjectId
        ? projects.find((p) => p.id === selectedHeaderProjectId) || activeProject
        : activeProject,
    [selectedHeaderProjectId, projects, activeProject]
  );

  const recordMatchesWorkspace = useCallback(
    (r: any): boolean => {
      if (!recordMatchesOrganization(r, orgMatchCtx)) return false;
      const recOrgId = typeof r?.organizationId === 'string' ? r.organizationId.trim() : '';
      if (
        userAssignedOrganizationIds &&
        userAssignedOrganizationIds.length > 0 &&
        recOrgId &&
        !userAssignedOrganizationIds.includes(recOrgId)
      ) {
        return false;
      }
      const recProjId = typeof r?.projectId === 'string' ? r.projectId.trim() : '';
      const isAllProjectsRecord = recProjId === 'ALL_PROJECTS';
      const recProjName = String(r?.projectName || r?.nameOfProject || '')
        .trim()
        .toLowerCase();

      // If user has explicit assignedProjectIds, only surface records belonging to those projects (or All Projects within org)
      if (!isAllProjectsRecord && userAssignedProjectIds && userAssignedProjectIds.length > 0) {
        if (recProjId) {
          if (!userAssignedProjectIds.includes(recProjId)) return false;
        } else if (recProjName) {
          const allowedNames = new Set(
            projects
              .filter((p) => userAssignedProjectIds.includes(p.id))
              .map((p) => p.name.trim().toLowerCase())
          );
          if (allowedNames.size > 0 && !allowedNames.has(recProjName)) return false;
        }
      }

      // If a specific project is selected in header/workspace, isolate to that project (plus All Projects vendors in same org)
      if (selectedHeaderProjectId) {
        if (isAllProjectsRecord) {
          return true;
        }
        if (recProjId) {
          return recProjId === selectedHeaderProjectId;
        }
        if (selectedProjectObj && recProjName) {
          return recProjName === selectedProjectObj.name.trim().toLowerCase();
        }
        return false;
      }

      return true;
    },
    [
      orgMatchCtx,
      userAssignedOrganizationIds,
      userAssignedProjectIds,
      selectedHeaderProjectId,
      selectedProjectObj,
      projects,
    ]
  );

  const orgScopedBeneficiaries = useMemo(
    () => beneficiaries.filter(recordMatchesWorkspace),
    [beneficiaries, recordMatchesWorkspace]
  );
  const orgScopedActivities = useMemo(
    () => activities.filter(recordMatchesWorkspace),
    [activities, recordMatchesWorkspace]
  );
  const orgScopedTrainings = useMemo(
    () => trainings.filter(recordMatchesWorkspace),
    [trainings, recordMatchesWorkspace]
  );
  const orgScopedNutritionLogs = useMemo(
    () => nutritionLogs.filter(recordMatchesWorkspace),
    [nutritionLogs, recordMatchesWorkspace]
  );
  const orgScopedConvergences = useMemo(
    () => convergences.filter(recordMatchesWorkspace),
    [convergences, recordMatchesWorkspace]
  );
  const orgScopedSprinklers = useMemo(
    () => sprinklers.filter(recordMatchesWorkspace),
    [sprinklers, recordMatchesWorkspace]
  );
  const orgScopedCropDemoRecords = useMemo(
    () => cropDemoRecords.filter(recordMatchesWorkspace),
    [cropDemoRecords, recordMatchesWorkspace]
  );
  const orgScopedWaterBudgets = useMemo(
    () => waterBudgets.filter(recordMatchesWorkspace),
    [waterBudgets, recordMatchesWorkspace]
  );
  const orgScopedNetPlans = useMemo(
    () => netPlans.filter(recordMatchesWorkspace),
    [netPlans, recordMatchesWorkspace]
  );
  const orgScopedRainfallLogs = useMemo(
    () => rainfallLogs.filter(recordMatchesWorkspace),
    [rainfallLogs, recordMatchesWorkspace]
  );
  const orgScopedDugwellLogs = useMemo(
    () => dugwellLogs.filter(recordMatchesWorkspace),
    [dugwellLogs, recordMatchesWorkspace]
  );
  const orgScopedWaterStorageStructures = useMemo(
    () => waterStorageStructures.filter(recordMatchesWorkspace),
    [waterStorageStructures, recordMatchesWorkspace]
  );
  const orgScopedSwcWorks = useMemo(
    () => swcWorks.filter(recordMatchesWorkspace),
    [swcWorks, recordMatchesWorkspace]
  );
  const orgScopedCropCuttingLogs = useMemo(
    () => cropCuttingLogs.filter(recordMatchesWorkspace),
    [cropCuttingLogs, recordMatchesWorkspace]
  );
  const orgScopedKharifCropSurveys = useMemo(
    () => kharifCropSurveys.filter(recordMatchesWorkspace),
    [kharifCropSurveys, recordMatchesWorkspace]
  );
  const orgScopedRabiCropSurveys = useMemo(
    () => rabiCropSurveys.filter(recordMatchesWorkspace),
    [rabiCropSurveys, recordMatchesWorkspace]
  );
  const orgScopedZaidCropSurveys = useMemo(
    () => zaidCropSurveys.filter(recordMatchesWorkspace),
    [zaidCropSurveys, recordMatchesWorkspace]
  );
  const orgScopedLandRecords = useMemo(
    () => landRecords.filter(recordMatchesWorkspace),
    [landRecords, recordMatchesWorkspace]
  );
  const orgScopedFinanceGrants = useMemo(
    () => financeGrants.filter(recordMatchesWorkspace),
    [financeGrants, recordMatchesWorkspace]
  );
  const orgScopedFinanceBudgets = useMemo(
    () => financeBudgets.filter(recordMatchesWorkspace),
    [financeBudgets, recordMatchesWorkspace]
  );
  const orgScopedFinanceExpenses = useMemo(
    () => financeExpenses.filter(recordMatchesWorkspace),
    [financeExpenses, recordMatchesWorkspace]
  );
  const orgScopedFinanceMasters = useMemo(
    () => financeMasters.filter(recordMatchesWorkspace),
    [financeMasters, recordMatchesWorkspace]
  );
  const orgScopedFinanceBeneficiaryAccounts = useMemo(
    () => financeBeneficiaryAccounts.filter(recordMatchesWorkspace),
    [financeBeneficiaryAccounts, recordMatchesWorkspace]
  );
  const orgScopedFinanceVendorAccounts = useMemo(
    () => financeVendorAccounts.filter(recordMatchesWorkspace),
    [financeVendorAccounts, recordMatchesWorkspace]
  );
  const orgScopedFinanceWorkOrders = useMemo(
    () => financeWorkOrders.filter(recordMatchesWorkspace),
    [financeWorkOrders, recordMatchesWorkspace]
  );
  const orgScopedFinancePurchaseOrders = useMemo(
    () => financePurchaseOrders.filter(recordMatchesWorkspace),
    [financePurchaseOrders, recordMatchesWorkspace]
  );

  const recordMatchesCostMasterScope = useCallback(
    (r: any): boolean => {
      if (!recordMatchesOrganization(r, orgMatchCtx)) return false;
      const recOrgId = typeof r?.organizationId === 'string' ? r.organizationId.trim() : '';
      if (
        userAssignedOrganizationIds &&
        userAssignedOrganizationIds.length > 0 &&
        recOrgId &&
        !userAssignedOrganizationIds.includes(recOrgId)
      ) {
        return false;
      }
      const recProjId = typeof r?.projectId === 'string' ? r.projectId.trim() : '';
      if (!recProjId || recProjId === 'ALL_PROJECTS') return true;
      return recordMatchesWorkspace(r);
    },
    [orgMatchCtx, userAssignedOrganizationIds, recordMatchesWorkspace]
  );

  const orgScopedCostCategories = useMemo(
    () => costCategories.filter(recordMatchesCostMasterScope),
    [costCategories, recordMatchesCostMasterScope]
  );
  const orgScopedCostCentres = useMemo(
    () => costCentres.filter(recordMatchesCostMasterScope),
    [costCentres, recordMatchesCostMasterScope]
  );

  const orgOnlyInventoryGodowns = useMemo(
    () =>
      inventoryGodowns.filter((r) => {
        if (!recordMatchesOrganization(r, orgMatchCtx)) return false;
        const recOrgId = typeof r?.organizationId === 'string' ? r.organizationId.trim() : '';
        if (
          userAssignedOrganizationIds &&
          userAssignedOrganizationIds.length > 0 &&
          recOrgId &&
          !userAssignedOrganizationIds.includes(recOrgId)
        ) {
          return false;
        }
        return true;
      }),
    [inventoryGodowns, orgMatchCtx, userAssignedOrganizationIds]
  );
  const orgScopedInventoryGodowns = useMemo(
    () => inventoryGodowns.filter(recordMatchesCostMasterScope),
    [inventoryGodowns, recordMatchesCostMasterScope]
  );
  const orgScopedInventoryItems = useMemo(
    () => inventoryItems.filter(recordMatchesCostMasterScope),
    [inventoryItems, recordMatchesCostMasterScope]
  );
  const orgScopedInventoryStockEntries = useMemo(
    () => inventoryStockEntries.filter(recordMatchesWorkspace),
    [inventoryStockEntries, recordMatchesWorkspace]
  );
  const orgScopedInventoryTransfers = useMemo(
    () =>
      inventoryTransfers.filter(
        (r) =>
          recordMatchesWorkspace(r) ||
          (r.toProjectId
            ? recordMatchesWorkspace({
                ...r,
                projectId: r.toProjectId,
                projectName: r.toProjectName,
              })
            : false)
      ),
    [inventoryTransfers, recordMatchesWorkspace]
  );
  const orgScopedInventoryAllocations = useMemo(
    () => inventoryAllocations.filter(recordMatchesWorkspace),
    [inventoryAllocations, recordMatchesWorkspace]
  );

  // Shared Domain Analytics & Cascading Filter Options (Organization -> State -> District -> Project -> Village)
  const domainData = useMemo(
    () => ({
      beneficiaries,
      landRecords,
      activities,
      trainings,
      nutritionLogs,
      convergences,
      sprinklers,
      cropDemoRecords,
      waterBudgets,
      netPlans,
      rainfallLogs,
      dugwellLogs,
      waterStorageStructures,
      swcWorks,
      cropCuttingLogs,
      kharifCropSurveys,
      rabiCropSurveys,
      zaidCropSurveys,
      financeGrants,
      financeMasters,
      financeBudgets,
      financeExpenses,
      financeBeneficiaryAccounts,
      financeVendorAccounts,
      costCategories,
      costCentres,
      financeWorkOrders,
      financePurchaseOrders,
      inventoryGodowns,
      inventoryItems,
      inventoryStockEntries,
      inventoryTransfers,
      inventoryAllocations,
      organizations,
      projects,
      projectLocations,
      locationDirectory,
      customForms: sidebarTempForms,
    }),
    [
      beneficiaries,
      landRecords,
      activities,
      trainings,
      nutritionLogs,
      convergences,
      sprinklers,
      cropDemoRecords,
      waterBudgets,
      netPlans,
      rainfallLogs,
      dugwellLogs,
      waterStorageStructures,
      swcWorks,
      cropCuttingLogs,
      kharifCropSurveys,
      rabiCropSurveys,
      zaidCropSurveys,
      financeGrants,
      financeMasters,
      financeBudgets,
      financeExpenses,
      financeBeneficiaryAccounts,
      financeVendorAccounts,
      costCategories,
      costCentres,
      financeWorkOrders,
      financePurchaseOrders,
      inventoryGodowns,
      inventoryItems,
      inventoryStockEntries,
      inventoryTransfers,
      inventoryAllocations,
      organizations,
      projects,
      projectLocations,
      locationDirectory,
      sidebarTempForms,
    ]
  );

  const filterOptions = useMemo(
    () => buildFilterOptions(domainData, geoFilters),
    [domainData, geoFilters]
  );

  const analytics = useMemo(
    () => computeFilteredAnalytics(domainData, geoFilters),
    [domainData, geoFilters]
  );

  const handleViewFormTable = useCallback((formKey: FormSelectionKey) => {
    setSelectedTableForm(formKey);
    setActiveTab('allRecords');
  }, []);

  const handleOpenFormTab = useCallback(
    (tabId: string) => {
      const formGatedTabs: ActiveTab[] = [
        'directory',
        'landRecords',
        'locationDirectory',
        'tempForms',
        'cra',
        'trainings',
        'nutrition',
        'convergence',
        'sprinkler',
        'cropDemo',
        'waterBudget',
        'netPlan',
        'rainfall',
        'dugwell',
        'waterStorageStructure',
        'swcWork',
        'cropCutting',
        'kharifCropSurvey',
        'rabiCropSurvey',
        'zaidCropSurvey',
        'financeGrants',
        'financeMasters',
        'financeBudgets',
        'financeExpenses',
        'financeBeneficiaryAccounts',
        'financeVendorAccounts',
        'financeCostCentres',
        'financeWorkOrders',
        'financePurchaseOrders',
        'inventoryGodowns',
        'inventoryCatalog',
        'inventoryTransfers',
        'inventoryAllocations',
        'inventoryReports',
      ];
      if (tabId.startsWith('cra:')) {
        const subKey = tabId.slice(4);
        if (isFormHiddenForUser(tabId, isAppOwner)) {
          showNotice('error', 'This form is currently hidden by the Administrator.');
          return;
        }
        if (!canAccessForm(profile, tabId)) {
          showNotice(
            'error',
            'Access restricted: This form is not assigned to your account. Contact your Admin, State Incharge, or Project Manager.'
          );
          return;
        }
        setCraRequestedSelection({ theme: CRA_THEME_LABEL, formKey: subKey, token: Date.now() });
        setActiveCraSelection({ theme: CRA_THEME_LABEL, formKey: subKey });
        setActiveTab('cra');
        setActiveSidebarFlyout(null);
        return;
      }
      if (isFormHiddenForUser(tabId, isAppOwner)) {
        showNotice('error', 'This module is currently hidden by the Administrator.');
        return;
      }
      if (formGatedTabs.includes(tabId as ActiveTab) && !canAccessForm(profile, tabId)) {
        showNotice(
          'error',
          'Access restricted: This form is not assigned to your account. Contact your Admin, State Incharge, or Project Manager.'
        );
        return;
      }
      setActiveTab(tabId as ActiveTab);
      setActiveSidebarFlyout(null);
    },
    [profile, isAppOwner, isFormHiddenForUser, showNotice]
  );

  const handleOpenCraRelatedForm = useCallback(
    (themeLabel: string, formKey: string) => {
      if (isFormHiddenForUser(`cra:${formKey}`, isAppOwner)) {
        showNotice('error', 'This form is currently hidden by the Administrator.');
        return;
      }
      if (!canAccessForm(profile, `cra:${formKey}`)) {
        showNotice(
          'error',
          'Access restricted: This form is not assigned to your account. Contact your Admin, State Incharge, or Project Manager.'
        );
        return;
      }
      setCraRequestedSelection({ theme: themeLabel, formKey, token: Date.now() });
      setActiveCraSelection({ theme: themeLabel, formKey });
      setActiveTab('cra');
      setActiveSidebarFlyout(null);
    },
    [profile, isAppOwner, isFormHiddenForUser, showNotice]
  );

  const handleOpenAndEditRecord = useCallback(
    (tabId: string, record: any) => {
      if (isViewOnlyProfile(profile)) {
        showNotice(
          'error',
          'View-Only access: Your account cannot edit records.'
        );
        return;
      }
      const permFormKey =
        tabId === 'cra' || tabId.startsWith('cra:')
          ? resolveCraSubFormKeyFromRecord(record)
          : tabId;
      if (isFormHiddenForUser(permFormKey, isAppOwner)) {
        showNotice('error', 'This form is currently hidden by the Administrator.');
        return;
      }
      const lockState = getFormDisabledState(permFormKey, isAppOwner);
      if (lockState.disabled) {
        showNotice('error', lockState.message);
        return;
      }
      if (!canAccessForm(profile, permFormKey)) {
        showNotice(
          'error',
          'Access restricted: This form is not assigned to your account.'
        );
        return;
      }
      if (!canEditForm(profile, permFormKey)) {
        showNotice(
          'error',
          'View-Only Form: Your Project Manager granted Form View access only for this form.'
        );
        return;
      }
      if (!canEditRecordForProfile(profile, record, permFormKey)) {
        showNotice(
          'error',
          'Field Workers can view records of all project villages, but can only edit forms for their own assigned village(s).'
        );
        return;
      }
      showEntryForm();
      handleOpenFormTab(tabId.startsWith('cra:') ? permFormKey : tabId);
      setPendingEdit({
        tab: (tabId.startsWith('cra:') ? 'cra' : tabId) as ActiveTab,
        record,
      });
    },
    [profile, isAppOwner, isFormHiddenForUser, getFormDisabledState, showNotice, showEntryForm, handleOpenFormTab]
  );

  const { activeScopedTempForms, archivedScopedTempFormsCount } = useMemo(() => {
    if (!profile) {
      return { activeScopedTempForms: [] as CustomForm[], archivedScopedTempFormsCount: 0 };
    }

    let restrictedProjectIds: Set<string> | null = null;
    if (
      profile.role === 'project_manager' ||
      profile.role === 'team_member' ||
      profile.role === 'field_worker'
    ) {
      const userEmail = String(profile.email ?? '').trim().toLowerCase();
      const assignedVillagesSet = new Set(
        (profile.assignedVillages || [])
          .map((v) => String(v ?? '').trim().toLowerCase())
          .filter(Boolean)
      );
      const matched = new Set<string>(userAssignedProjectIds || []);
      for (const m of projectTeamMembers) {
        if (String(m.memberEmail ?? '').trim().toLowerCase() === userEmail && m.projectId) {
          matched.add(m.projectId);
        }
      }
      for (const p of projects) {
        if (p.createdByUid === profile.uid) {
          matched.add(p.id);
        }
      }
      if (assignedVillagesSet.size > 0) {
        for (const loc of projectLocations) {
          if (assignedVillagesSet.has(String(loc.village ?? '').trim().toLowerCase()) && loc.projectId) {
            matched.add(loc.projectId);
          }
        }
      }
      if (matched.size > 0) {
        restrictedProjectIds = matched;
      }
    }

    const scoped = sidebarTempForms.filter((tf) => {
      if (!recordMatchesOrganization(tf, orgMatchCtx)) return false;
      if (restrictedProjectIds && restrictedProjectIds.size > 0) {
        const inAssignedProject = Boolean(tf.projectId) && restrictedProjectIds.has(tf.projectId!);
        const isOwn = tf.createdByUid === profile.uid;
        if (!inAssignedProject && !isOwn) return false;
      }
      if (selectedHeaderProjectId) {
        return tf.projectId === selectedHeaderProjectId;
      }
      return true;
    });

    return {
      activeScopedTempForms: scoped.filter((tf) => !tf.isArchived),
      archivedScopedTempFormsCount: scoped.filter((tf) => Boolean(tf.isArchived)).length,
    };
  }, [
    sidebarTempForms,
    orgMatchCtx,
    profile,
    projects,
    projectLocations,
    projectTeamMembers,
    selectedHeaderProjectId,
    userAssignedProjectIds,
  ]);

  const openTempFormsSection = (
    mode: 'list' | 'archived' | 'design' | 'fill' | 'import',
    formId: string | null = null
  ) => {
    setSelectedTempFormId(formId);
    setTempFormInitialMode(mode);
    setTempFormNavKey((k) => k + 1);
    setActiveTab('tempForms');
  };

  // Redirect away from restricted or unassigned tabs
  useEffect(() => {
    if (activeTab === 'ownerPanel' && !isAppOwner) {
      setActiveTab('dashboard');
      return;
    }
    if (
      (activeTab === 'security' || activeTab === 'userDirectory') &&
      permissions &&
      !permissions.canViewUsers
    ) {
      setActiveTab('dashboard');
      return;
    }
    if (activeTab === 'projects' && permissions && !permissions.canManageProjects) {
      setActiveTab('dashboard');
      return;
    }
    const formGatedTabs: ActiveTab[] = [
      'directory',
      'landRecords',
      'locationDirectory',
      'tempForms',
      'cra',
      'trainings',
      'nutrition',
      'convergence',
      'sprinkler',
      'cropDemo',
      'waterBudget',
      'netPlan',
      'rainfall',
      'dugwell',
      'waterStorageStructure',
      'swcWork',
      'cropCutting',
      'kharifCropSurvey',
      'rabiCropSurvey',
      'zaidCropSurvey',
      'financeGrants',
      'financeMasters',
      'financeBudgets',
      'financeExpenses',
      'financeBeneficiaryAccounts',
      'financeVendorAccounts',
      'financeCostCentres',
      'financeWorkOrders',
      'financePurchaseOrders',
      'inventoryGodowns',
      'inventoryCatalog',
      'inventoryTransfers',
      'inventoryAllocations',
      'inventoryReports',
    ];
    if (profile && formGatedTabs.includes(activeTab) && !canAccessForm(profile, activeTab)) {
      setActiveTab('dashboard');
      return;
    }
    if (profile && !isAppOwner && isFormHiddenForUser(activeFormKeyForUi, false)) {
      const fallbackOrder: ActiveTab[] = ['dashboard', 'myDashboard', 'allRecords', 'directory'];
      const nextFallback = fallbackOrder.find(
        (candidate) => candidate !== activeTab && !isFormHiddenForUser(candidate, false)
      );
      if (nextFallback) {
        setActiveTab(nextFallback);
      }
    }
  }, [activeTab, activeFormKeyForUi, isAppOwner, isFormHiddenForUser, permissions, profile]);

  const refreshSingleModule = useCallback(
    async <T,>(
      module: ModuleKey,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      if (!profile) return;
      try {
        if (module === 'beneficiaries') {
          const rows = await fetchBeneficiariesFromApi();
          setter(rows as unknown as T[]);
          return;
        }
        const freshList = await fetchModuleRecords(module, profile);
        setter(freshList as T[]);
      } catch (err) {
        console.error(`Background refresh failed for ${module}:`, err);
      }
    },
    [profile]
  );

  // Resolve & enforce organization and project metadata so every saved record stays inside its organization & project
  const enrichRecordWithOrganization = useCallback(
    (rawRecord: Record<string, unknown>): Record<string, unknown> => {
      const next = { ...rawRecord };

      // 1. Resolve Project scope
      let rawProjectId = typeof next.projectId === 'string' ? next.projectId.trim() : '';
      const rawOrgHint = typeof next.organizationId === 'string' ? next.organizationId.trim() : '';
      if (!rawProjectId && selectedProjectObj) {
        rawProjectId = selectedProjectObj.id;
        next.projectId = selectedProjectObj.id;
        if (!String(next.projectName || '').trim()) {
          next.projectName = selectedProjectObj.name;
        }
      } else if (!rawProjectId && userAssignedProjectIds && userAssignedProjectIds.length > 0) {
        const candidateProj =
          (rawOrgHint
            ? projects.find(
                (p) =>
                  userAssignedProjectIds.includes(p.id) &&
                  p.organizationId === rawOrgHint
              )
            : undefined) ||
          projects.find((p) => userAssignedProjectIds.includes(p.id));
        if (candidateProj) {
          rawProjectId = candidateProj.id;
          next.projectId = candidateProj.id;
          if (!String(next.projectName || '').trim()) {
            next.projectName = candidateProj.name;
          }
        } else {
          rawProjectId = userAssignedProjectIds[0];
          next.projectId = userAssignedProjectIds[0];
        }
      } else if (rawProjectId && !String(next.projectName || '').trim()) {
        const foundProj = projects.find((p) => p.id === rawProjectId);
        if (foundProj) {
          next.projectName = foundProj.name;
        }
      }

      // 2. Resolve Organization scope
      if (singleLockedOrgId) {
        const lockedOrg = organizations.find((o) => o.id === singleLockedOrgId);
        next.organizationId = singleLockedOrgId;
        next.organizationName = lockedOrg?.name || profile?.organizationName || '';
        return next;
      }

      const isOrgAllowed = (orgId: string) =>
        !userAssignedOrganizationIds ||
        userAssignedOrganizationIds.length === 0 ||
        userAssignedOrganizationIds.includes(orgId);

      const rawOrgId = typeof next.organizationId === 'string' ? next.organizationId.trim() : '';

      if (rawOrgId && isOrgAllowed(rawOrgId)) {
        const org = organizations.find((o) => o.id === rawOrgId);
        if (org && !String(next.organizationName || '').trim()) {
          next.organizationName = org.name;
        }
        return next;
      }

      if (rawProjectId) {
        const proj = projects.find((p) => p.id === rawProjectId);
        if (proj?.organizationId && isOrgAllowed(proj.organizationId)) {
          next.organizationId = proj.organizationId;
          next.organizationName =
            proj.organizationName ||
            organizations.find((o) => o.id === proj.organizationId)?.name ||
            '';
          return next;
        }
      }

      if (activeOrganization && isOrgAllowed(activeOrganization.id)) {
        next.organizationId = activeOrganization.id;
        next.organizationName = activeOrganization.name;
        return next;
      }

      if (userAssignedOrganizationIds && userAssignedOrganizationIds.length > 0) {
        const fallbackOrgId = userAssignedOrganizationIds[0];
        const fallbackOrg = organizations.find((o) => o.id === fallbackOrgId);
        next.organizationId = fallbackOrgId;
        next.organizationName = fallbackOrg?.name || profile?.organizationName || '';
      }
      return next;
    },
    [
      singleLockedOrgId,
      userAssignedOrganizationIds,
      organizations,
      projects,
      activeOrganization,
      selectedProjectObj,
      userAssignedProjectIds,
      profile?.organizationName,
    ]
  );

  // Generic RBAC-checked Cloud Database CRUD helpers
  const handleCreateRecord = async <T extends { id: string }>(
    module: ModuleKey,
    item: T,
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    options?: { throwOnError?: boolean }
  ): Promise<boolean> => {
    const throwOnError = Boolean(options?.throwOnError);
    if (!profile) {
      const msg = 'You must be signed in to save records.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    if (isViewOnlyProfile(profile) || !permissions?.canCreateRecords) {
      const msg = 'View-Only access: Your account does not have permission to add or edit data.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    const formKey =
      module === 'activities'
        ? resolveCraSubFormKeyFromRecord(item)
        : MODULE_TO_FORM_KEY[module];
    if (formKey && isFormHiddenForUser(formKey, isAppOwner)) {
      const msg = 'This form is currently hidden by the Administrator.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    if (formKey) {
      const lockState = getFormDisabledState(formKey, isAppOwner);
      if (lockState.disabled) {
        showNotice('error', lockState.message);
        if (throwOnError) throw new Error(lockState.message);
        return false;
      }
    }
    if (formKey && !canAccessForm(profile, formKey)) {
      const msg = 'Access restricted: This form is not assigned to your account.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    if (formKey && !canEditForm(profile, formKey)) {
      const msg =
        'View-Only Form: You can view records on this form, but adding new entries is disabled.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    setSavingRecord(true);
    try {
      const scopedPayload = enrichRecordWithOrganization(
        item as unknown as Record<string, unknown>
      );
      const isBeneficiaryApi = module === 'beneficiaries';
      const created = isBeneficiaryApi
        ? await createBeneficiaryViaApi(scopedPayload as unknown as Beneficiary)
        : await createModuleRecord(module, scopedPayload, profile);

      setter((prev) => {
        const filtered = prev.filter((row) => row.id !== (created as any).id);
        return [created as unknown as T, ...filtered];
      });
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId:
          String(
            (created as any).projectId ||
              (activeProjectId && activeProjectId !== 'ALL' ? activeProjectId : '') ||
              ''
          ) || null,
        action: 'CREATE',
        resourceType: module,
        resourceId: String((created as any).id || ''),
        village: String((created as any).village || '') || null,
        summary: `Created ${module} entry in ${String((created as any).village || 'portal')}${
          (created as any).organizationName ? ` [${(created as any).organizationName}]` : ''
        }`,
      });
      showNotice(
        'success',
        isBeneficiaryApi
          ? 'Beneficiary record saved successfully.'
          : 'Record saved successfully.'
      );
      return true;
    } catch (err: unknown) {
      const userMsg =
        module === 'beneficiaries' && err instanceof Error
          ? err.message
          : formatApiUserMessage(err, 'Could not save entry.');
      showNotice('error', userMsg);
      if (throwOnError) {
        throw new Error(userMsg);
      }
      return false;
    } finally {
      setSavingRecord(false);
    }
  };

  const handleCreateBeneficiaryFamilyBatch = async (
    members: Beneficiary[]
  ): Promise<boolean> => {
    if (!profile) {
      const msg = 'You must be signed in to save records.';
      showNotice('error', msg);
      throw new Error(msg);
    }
    if (isViewOnlyProfile(profile) || !permissions?.canCreateRecords) {
      const msg = 'View-Only access: Your account does not have permission to add or edit data.';
      showNotice('error', msg);
      throw new Error(msg);
    }
    const formKey = MODULE_TO_FORM_KEY.beneficiaries;
    if (formKey && isFormHiddenForUser(formKey, isAppOwner)) {
      const msg = 'This form is currently hidden by the Administrator.';
      showNotice('error', msg);
      throw new Error(msg);
    }
    if (formKey) {
      const lockState = getFormDisabledState(formKey, isAppOwner);
      if (lockState.disabled) {
        showNotice('error', lockState.message);
        throw new Error(lockState.message);
      }
    }
    if (formKey && !canAccessForm(profile, formKey)) {
      const msg = 'Access restricted: This form is not assigned to your account.';
      showNotice('error', msg);
      throw new Error(msg);
    }
    if (formKey && !canEditForm(profile, formKey)) {
      const msg =
        'View-Only Form: You can view records on this form, but adding new entries is disabled.';
      showNotice('error', msg);
      throw new Error(msg);
    }
    setSavingRecord(true);
    try {
      const scopedMembers = members.map(
        (m) =>
          enrichRecordWithOrganization(m as unknown as Record<string, unknown>) as unknown as Beneficiary
      );
      const createdList = await createBeneficiaryFamilyBatchViaApi(scopedMembers);
      setBeneficiaries((prev) => {
        const createdIds = new Set(createdList.map((c) => c.id));
        const remaining = prev.filter((row) => !createdIds.has(row.id));
        return [...createdList, ...remaining];
      });
      const primary = createdList[0];
      if (primary) {
        void recordAuditLog({
          actorUid: profile.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
          ownerAdminUid: tenantAdminUid,
          projectId:
            String(
              primary.projectId ||
                (activeProjectId && activeProjectId !== 'ALL' ? activeProjectId : '') ||
                ''
            ) || null,
          action: 'CREATE',
          resourceType: 'beneficiaries',
          resourceId: String(primary.id || ''),
          village: String(primary.village || '') || null,
          summary: `Created household family ${primary.familyUniqueId || primary.uniqueId} (${createdList.length} member${createdList.length === 1 ? '' : 's'}) in ${String(primary.village || 'portal')}`,
        });
      }
      showNotice(
        'success',
        `Saved family ${primary?.familyUniqueId || ''} with ${createdList.length} member${createdList.length === 1 ? '' : 's'} successfully.`
      );
      return true;
    } catch (err: unknown) {
      const userMsg =
        err instanceof Error ? err.message : formatApiUserMessage(err, 'Could not save family.');
      showNotice('error', userMsg);
      throw new Error(userMsg);
    } finally {
      setSavingRecord(false);
    }
  };

  const handleUpdateRecord = async <T extends { id: string }>(
    module: ModuleKey,
    updated: T,
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    options?: { throwOnError?: boolean }
  ): Promise<boolean> => {
    const throwOnError = Boolean(options?.throwOnError);
    if (!profile) {
      const msg = 'You must be signed in to update records.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    if (isViewOnlyProfile(profile)) {
      const msg = 'View-Only access: Your account cannot edit existing records.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    const formKey =
      module === 'activities'
        ? resolveCraSubFormKeyFromRecord(updated)
        : MODULE_TO_FORM_KEY[module];
    if (formKey && isFormHiddenForUser(formKey, isAppOwner)) {
      const msg = 'This form is currently hidden by the Administrator.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    if (formKey) {
      const lockState = getFormDisabledState(formKey, isAppOwner);
      if (lockState.disabled) {
        showNotice('error', lockState.message);
        if (throwOnError) throw new Error(lockState.message);
        return false;
      }
    }
    if (formKey && !canAccessForm(profile, formKey)) {
      const msg = 'Access restricted: This form is not assigned to your account.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    if (formKey && !canEditForm(profile, formKey)) {
      const msg =
        'View-Only Form: You can view records on this form, but editing entries is disabled.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return false;
    }
    setSavingRecord(true);
    try {
      const scopedPayload = enrichRecordWithOrganization(
        updated as unknown as Record<string, unknown>
      );
      const isBeneficiaryApi = module === 'beneficiaries';
      const saved = isBeneficiaryApi
        ? await updateBeneficiaryViaApi(scopedPayload as unknown as Beneficiary)
        : await updateModuleRecord(module, updated.id, scopedPayload, profile);

      setter((prev) =>
        prev.map((row) => (row.id === updated.id ? (saved as unknown as T) : row))
      );
      void refreshSingleModule(module, setter);
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId:
          String(
            (saved as any).projectId ||
              (activeProjectId && activeProjectId !== 'ALL' ? activeProjectId : '') ||
              ''
          ) || null,
        action: 'UPDATE',
        resourceType: module,
        resourceId: updated.id,
        village: String((saved as any).village || '') || null,
        summary: `Updated ${module} entry (${updated.id})`,
      });
      showNotice(
        'success',
        isBeneficiaryApi
          ? 'Beneficiary record updated successfully.'
          : 'Record updated successfully.'
      );
      return true;
    } catch (err: unknown) {
      const userMsg =
        module === 'beneficiaries' && err instanceof Error
          ? err.message
          : formatApiUserMessage(
              err,
              'You do not have permission to update this entry.'
            );
      showNotice('error', userMsg);
      if (throwOnError) {
        throw new Error(userMsg);
      }
      return false;
    } finally {
      setSavingRecord(false);
    }
  };

  const handleDeleteRecord = async <T extends { id: string }>(
    module: ModuleKey,
    id: string,
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    options?: { throwOnError?: boolean }
  ) => {
    const throwOnError = Boolean(options?.throwOnError);
    if (!profile) return;
    if (isViewOnlyProfile(profile) || !permissions?.canDeleteRecords) {
      const msg = isViewOnlyProfile(profile)
        ? 'View-Only access: Your account cannot delete records.'
        : 'Access denied: You do not have permission to delete records.';
      showNotice('error', msg);
      if (throwOnError) throw new Error(msg);
      return;
    }
    const delFormKey = MODULE_TO_FORM_KEY[module];
    if (delFormKey) {
      if (isFormHiddenForUser(delFormKey, isAppOwner)) {
        const msg = 'This form is currently hidden by the Administrator.';
        showNotice('error', msg);
        if (throwOnError) throw new Error(msg);
        return;
      }
      const lockState = getFormDisabledState(delFormKey, isAppOwner);
      if (lockState.disabled) {
        showNotice('error', lockState.message);
        if (throwOnError) throw new Error(lockState.message);
        return;
      }
    }
    setSavingRecord(true);
    try {
      const isBeneficiaryApi = module === 'beneficiaries';
      if (isBeneficiaryApi) {
        await deleteBeneficiaryViaApi(id);
      } else {
        const deleted = await deleteModuleRecord(module, id, profile);
        if (!deleted) {
          const msg = 'Record not found.';
          showNotice('error', msg);
          if (throwOnError) throw new Error(msg);
          return;
        }
      }
      setter((prev) => prev.filter((row) => row.id !== id));
      void refreshSingleModule(module, setter);
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: activeProjectId && activeProjectId !== 'ALL' ? activeProjectId : null,
        action: 'DELETE',
        resourceType: module,
        resourceId: id,
        summary: `Deleted ${module} entry (${id})`,
      });
      showNotice(
        'success',
        isBeneficiaryApi
          ? 'Beneficiary record deleted successfully.'
          : 'Record deleted successfully.'
      );
    } catch (err: unknown) {
      const userMsg =
        module === 'beneficiaries' && err instanceof Error
          ? err.message
          : formatApiUserMessage(
              err,
              'You do not have permission to delete this entry.'
            );
      showNotice('error', userMsg);
      if (throwOnError) {
        throw new Error(userMsg);
      }
    } finally {
      setSavingRecord(false);
    }
  };

  const handleExportCSV = (rows: any[], filename: string) => {
    if (!permissions?.canExportData) {
      showNotice(
        'error',
        'Access denied: CSV exports require Project Manager, State Incharge, or Admin level.'
      );
      return;
    }
    const orgPrefix = activeOrganization?.code
      ? `${activeOrganization.code.replace(/[^a-zA-Z0-9_-]+/g, '_')}_`
      : '';
    const projPrefix = selectedProjectObj?.code
      ? `${selectedProjectObj.code.replace(/[^a-zA-Z0-9_-]+/g, '_')}_`
      : '';
    const combinedPrefix = `${orgPrefix}${projPrefix}`;
    const finalName =
      combinedPrefix && !filename.startsWith(combinedPrefix)
        ? `${combinedPrefix}${filename}`
        : filename;
    downloadCSV(rows, finalName);
  };

  // Admin-only Seed Data helper
  const handleLoadSeedData = async () => {
    if (!profile || !permissions?.canSeedOrReset) {
      showNotice('error', 'Only Administrators can populate demo data.');
      return;
    }
    setSavingRecord(true);
    try {
      if (beneficiaries.length === 0) {
        await syncBackendAuth();
        for (const seedBen of SEED_BENEFICIARIES) {
          await createBeneficiaryViaApi(
            enrichRecordWithOrganization(seedBen as unknown as Record<string, unknown>) as unknown as Beneficiary
          );
        }
      }
      await seedAllModuleData(
        {
          activities: SEED_CRA_ACTIVITIES,
          trainings: SEED_TRAININGS,
          nutritionLogs: SEED_HEALTH_NUTRITION,
          convergences: SEED_CONVERGENCE,
          sprinklers: SEED_SPRINKLER,
        },
        profile,
        { excludeModules: ['beneficiaries'] }
      );
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'SEED_DATA',
        resourceType: 'system',
        summary: 'Populated demo dataset across all modules',
      });
      await loadMasterData();
      showNotice('success', 'Demo dataset populated across all modules.');
    } catch (err: unknown) {
      showNotice(
        'error',
        formatApiUserMessage(err, 'Failed to populate demo data.')
      );
    } finally {
      setSavingRecord(false);
    }
  };

  // One-time browser localStorage -> Cloud Database sync for legacy entries
  const handleSyncLocalStorage = async () => {
    if (!profile || syncingLocal) return;
    setSyncingLocal(true);
    try {
      const result = await syncLocalStorageEntriesToFirestore(profile, {
        beneficiaries,
        landRecords,
        activities,
        trainings,
        nutritionLogs,
        convergences,
        sprinklers,
        cropDemoRecords,
        waterBudgets,
        netPlans,
        rainfallLogs,
        dugwellLogs,
        waterStorageStructures,
        swcWorks,
        cropCuttingLogs,
        kharifCropSurveys,
        rabiCropSurveys,
        zaidCropSurveys,
        financeGrants,
        financeBudgets,
        financeExpenses,
        financeMasters,
        financeBeneficiaryAccounts,
        financeVendorAccounts,
        financeWorkOrders,
        financePurchaseOrders,
        costCategories,
        costCentres,
        inventoryGodowns,
        inventoryItems,
        inventoryStockEntries,
        inventoryTransfers,
        inventoryAllocations,
      });
      const remaining = detectUnsyncedLocalStorageEntries();
      setLocalScan(remaining.totalRecords > 0 ? remaining : null);

      if (result.failed > 0) {
        showNotice(
          'error',
          `Synced ${result.imported} record(s) to Cloud Database (${result.skippedDuplicates} duplicates skipped), but ${result.failed} failed. Check permissions or village scope.`
        );
      } else {
        showNotice(
          'success',
          `Synced ${result.imported} local browser record(s) to Cloud Database${
            result.skippedDuplicates > 0
              ? ` (${result.skippedDuplicates} already existed)`
              : ''
          }.`
        );
      }
    } catch (err: unknown) {
      showNotice(
        'error',
        formatApiUserMessage(err, 'Failed to sync local browser records to Cloud Database.')
      );
    } finally {
      setSyncingLocal(false);
    }
  };

  const handleDismissLocalSync = () => {
    dismissLocalStorageSyncBanner();
    setLocalScan(null);
  };

  // Complete live Cloud Database JSON backup download (scoped to active organization when isolated)
  const handleBackupData = async () => {
    if (!profile || !permissions?.canBackupDatabase || backingUp) return;
    setBackingUp(true);
    try {
      const dataGroup = await buildFullFirestoreBackup(
        {
          beneficiaries: orgScopedBeneficiaries,
          landRecords: orgScopedLandRecords,
          activities: orgScopedActivities,
          trainings: orgScopedTrainings,
          nutritionLogs: orgScopedNutritionLogs,
          convergences: orgScopedConvergences,
          sprinklers: orgScopedSprinklers,
          cropDemoRecords: orgScopedCropDemoRecords,
          waterBudgets: orgScopedWaterBudgets,
          netPlans: orgScopedNetPlans,
          rainfallLogs: orgScopedRainfallLogs,
          dugwellLogs: orgScopedDugwellLogs,
          waterStorageStructures: orgScopedWaterStorageStructures,
          swcWorks: orgScopedSwcWorks,
          cropCuttingLogs: orgScopedCropCuttingLogs,
          kharifCropSurveys: orgScopedKharifCropSurveys,
          rabiCropSurveys: orgScopedRabiCropSurveys,
          zaidCropSurveys: orgScopedZaidCropSurveys,
          financeGrants: orgScopedFinanceGrants,
          financeBudgets: orgScopedFinanceBudgets,
          financeExpenses: orgScopedFinanceExpenses,
          financeMasters: orgScopedFinanceMasters,
          financeBeneficiaryAccounts: orgScopedFinanceBeneficiaryAccounts,
          financeVendorAccounts: orgScopedFinanceVendorAccounts,
          financeWorkOrders: orgScopedFinanceWorkOrders,
          financePurchaseOrders: orgScopedFinancePurchaseOrders,
          costCategories: orgScopedCostCategories,
          costCentres: orgScopedCostCentres,
          inventoryGodowns: orgScopedInventoryGodowns,
          inventoryItems: orgScopedInventoryItems,
          inventoryStockEntries: orgScopedInventoryStockEntries,
          inventoryTransfers: orgScopedInventoryTransfers,
          inventoryAllocations: orgScopedInventoryAllocations,
        },
        profile
      );
      const scopedBackup =
        activeOrganization || selectedProjectObj
          ? {
              ...dataGroup,
              organizationScope: activeOrganization
                ? {
                    id: activeOrganization.id,
                    name: activeOrganization.name,
                    code: activeOrganization.code,
                  }
                : null,
              projectScope: selectedProjectObj
                ? {
                    id: selectedProjectObj.id,
                    name: selectedProjectObj.name,
                    code: selectedProjectObj.code,
                  }
                : null,
              projects: Array.isArray(dataGroup.projects)
                ? dataGroup.projects.filter(
                    (p: any) =>
                      recordMatchesOrganization(p, orgMatchCtx) &&
                      (!selectedProjectObj || p.id === selectedProjectObj.id)
                  )
                : [],
              customForms: Array.isArray(dataGroup.customForms)
                ? dataGroup.customForms.filter(
                    (cf: any) =>
                      recordMatchesOrganization(cf, orgMatchCtx) &&
                      (!selectedProjectObj || cf.projectId === selectedProjectObj.id)
                  )
                : [],
            }
          : dataGroup;
      const blob = new Blob([JSON.stringify(scopedBackup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const orgSlug = activeOrganization?.code
        ? `${activeOrganization.code.replace(/[^a-zA-Z0-9_-]+/g, '_')}_`
        : '';
      const projSlug = selectedProjectObj?.code
        ? `${selectedProjectObj.code.replace(/[^a-zA-Z0-9_-]+/g, '_')}_`
        : '';
      link.download = `${orgSlug}${projSlug}CRA_MasterBackup_${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showNotice(
        'success',
        selectedProjectObj
          ? `Project backup downloaded for ${selectedProjectObj.name}.`
          : activeOrganization
            ? `Organization backup downloaded for ${activeOrganization.name}.`
            : 'Full Cloud Database backup downloaded.'
      );
    } catch (err: unknown) {
      showNotice(
        'error',
        formatApiUserMessage(err, 'Unable to generate Cloud Database backup.')
      );
    } finally {
      setBackingUp(false);
    }
  };

  const updateSidebarFlyoutPosition = useCallback(() => {
    if (!activeSidebarFlyout) return;
    const triggerEl = sidebarCategoryTriggerRefs.current[activeSidebarFlyout];
    const asideEl = sidebarAsideRef.current;
    if (!triggerEl || !asideEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const asideRect = asideEl.getBoundingClientRect();
    const flyoutWidth = sidebarFlyoutRef.current?.offsetWidth || 288;
    const flyoutHeight = sidebarFlyoutRef.current?.offsetHeight || 280;

    const left = Math.min(
      asideRect.right + 6,
      Math.max(8, window.innerWidth - flyoutWidth - 12)
    );
    const maxTop = Math.max(12, window.innerHeight - flyoutHeight - 12);
    const top = Math.max(12, Math.min(triggerRect.top, maxTop));
    setSidebarFlyoutPos({ top: Math.round(top), left: Math.round(left) });
  }, [activeSidebarFlyout]);

  useLayoutEffect(() => {
    updateSidebarFlyoutPosition();
  }, [updateSidebarFlyoutPosition, activeScopedTempForms.length]);

  useEffect(() => {
    if (!activeSidebarFlyout) return;
    const handleResize = () => updateSidebarFlyoutPosition();
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sidebarFlyoutRef.current?.contains(target)) return;
      const triggers = Object.values(
        sidebarCategoryTriggerRefs.current
      ) as Array<HTMLButtonElement | null>;
      const clickedTrigger = triggers.some((el) => el?.contains(target));
      if (clickedTrigger) return;
      setActiveSidebarFlyout(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveSidebarFlyout(null);
    };
    window.addEventListener('resize', handleResize);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeSidebarFlyout, updateSidebarFlyoutPosition]);

  const selectTabFromFlyout = (tabId: ActiveTab) => {
    setActiveTab(tabId);
    setActiveSidebarFlyout(null);
  };

  const selectTempFormFromFlyout = (
    mode: 'list' | 'archived' | 'design' | 'fill' | 'import',
    formId: string | null = null
  ) => {
    openTempFormsSection(mode, formId);
    setActiveSidebarFlyout(null);
  };

  const allowedCraFormKeys = useMemo(
    () =>
      DYNAMIC_CONSOLE_THEMES.flatMap((theme) =>
        theme.forms
          .filter(
            (form) =>
              canAccessForm(profile, `cra:${form.key}`) &&
              !isFormHiddenForUser(`cra:${form.key}`, isAppOwner)
          )
          .map((form) => form.key)
      ),
    [profile, isAppOwner, isFormHiddenForUser]
  );

  // Authentication Gates
  if (authLoading) {
    return (
      <div className="h-screen w-screen bg-slate-950 flex items-center justify-center text-white font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-slate-300">Verifying security session...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile || !roleMeta || !permissions || pendingRoleChoice) {
    return (
      <LoginScreen
        onSignInGoogle={signInWithGoogle}
        onSignInEmailPassword={signInWithEmailPassword}
        onRegisterEmailPassword={registerWithEmailPassword}
        onChooseAssignedRole={chooseAssignedRole}
        onChooseOwnAdminAccount={chooseOwnAdminAccount}
        onSignOut={firebaseUser ? logout : undefined}
        onClearError={clearAuthError}
        error={authError}
        isSignedInButBlocked={Boolean(firebaseUser && !profile && !pendingRoleChoice)}
        userEmail={firebaseUser?.email}
        pendingRoleChoice={pendingRoleChoice}
        switchingAccountMode={switchingAccountMode}
      />
    );
  }

  const assignedRoleMeta = assignedInvitation
    ? getRoleMetadata(assignedInvitation.role)
    : null;
  const isInOwnAdminMode =
    profile.activeAccountMode === 'own_admin' ||
    (profile.role === 'admin' && !profile.organizationId && !assignedInvitation);

  const handleWorkspaceModeSwitch = async (targetMode: 'own_admin' | 'assigned_role') => {
    if (switchingAccountMode) return;
    if (targetMode === 'own_admin' && !profile.hasOwnAdminAccount) {
      setOwnAdminFullName(profile.displayName || '');
      setOwnAdminMobileNo(profile.mobileNo || '');
      setOwnAdminStateName(profile.stateName || '');
      setOwnAdminModalOpen(true);
      return;
    }
    try {
      await switchAccountMode(targetMode);
      setActiveTab('dashboard');
      showToast(
        'success',
        targetMode === 'own_admin'
          ? 'Switched to your Own Account (Admin · Full Access).'
          : `Switched to your Assigned Role (${assignedRoleMeta?.label || 'Assigned'}).`
      );
    } catch (err) {
      showToast(
        'error',
        formatApiUserMessage(err, 'Unable to switch workspace mode right now.')
      );
    }
  };

  const handleConfirmCreateOwnAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = ownAdminFullName.trim();
    const cleanMobile = ownAdminMobileNo.trim();
    const cleanState = ownAdminStateName.trim();
    if (!cleanName || !cleanState) {
      showToast('error', 'Please enter your Full Name and State.');
      return;
    }
    const digits = cleanMobile.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      showToast('error', 'Please enter a valid Mobile No. (10 to 15 digits).');
      return;
    }
    try {
      await switchAccountMode('own_admin', {
        fullName: cleanName,
        mobileNo: cleanMobile,
        stateName: cleanState,
      });
      setOwnAdminModalOpen(false);
      setActiveTab('dashboard');
      showToast(
        'success',
        'Your Own Admin Account (Full Access) is ready! You can switch back to your assigned role anytime.'
      );
    } catch (err) {
      showToast(
        'error',
        formatApiUserMessage(err, 'Could not create your Own Admin Account.')
      );
    }
  };

  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, formNumber: null },
    { id: 'directory', label: 'Beneficiary Register', icon: Users, formNumber: null },
    { id: 'trainings', label: 'Trainings & Meetings', icon: Users2, formNumber: 2 },
    { id: 'nutrition', label: 'Health & nutrition', icon: Heart, formNumber: 3 },
    { id: 'convergence', label: 'Convergence', icon: Network, formNumber: 4 },
    { id: 'sprinkler', label: 'Beneficiary Cash Contribution Register', icon: Droplets, formNumber: 5 },
    { id: 'cropDemo', label: 'Crop Demo Sheet', icon: Wheat, formNumber: 8 },
    { id: 'waterBudget', label: 'Water Budget', icon: Waves, formNumber: 9 },
    { id: 'netPlan', label: 'Net Planning', icon: MapIcon, formNumber: 10 },
    { id: 'rainfall', label: 'Daily Rainfall Log', icon: CloudRain, formNumber: 11 },
    { id: 'dugwell', label: 'Dugwell Water Level', icon: Gauge, formNumber: 12 },
    { id: 'waterStorageStructure', label: 'Water Storage Structure (WHS)', icon: Waves, formNumber: null },
    { id: 'swcWork', label: 'Soil & Water Conservation (SWC) Works', icon: Layers, formNumber: null },
    { id: 'cropCutting', label: 'Crop Cutting Data', icon: Scissors, formNumber: 13 },
  ] as const;

  const isViewOnly = isViewOnlyProfile(profile);
  const allFormTabIds: ActiveTab[] = [
    'directory',
    'landRecords',
    'locationDirectory',
    'cra',
    'trainings',
    'nutrition',
    'convergence',
    'sprinkler',
    'cropDemo',
    'waterBudget',
    'netPlan',
    'rainfall',
    'dugwell',
    'waterStorageStructure',
    'swcWork',
    'cropCutting',
    'kharifCropSurvey',
    'rabiCropSurvey',
    'zaidCropSurvey',
    'financeGrants',
    'financeMasters',
    'financeBudgets',
    'financeExpenses',
    'financeBeneficiaryAccounts',
    'financeVendorAccounts',
    'financeCostCentres',
    'financeWorkOrders',
    'financePurchaseOrders',
    'inventoryGodowns',
    'inventoryCatalog',
    'inventoryTransfers',
    'inventoryAllocations',
    'inventoryReports',
    'tempForms',
  ];
  const activeFormPermissionKey =
    activeTab === 'cra'
      ? `cra:${activeCraSelection?.formKey || allowedCraFormKeys[0] || CROP_ROTATION_FORM_KEY}`
      : activeTab;
  const isCurrentFormViewOnly =
    allFormTabIds.includes(activeTab) && !canEditForm(profile, activeFormPermissionKey);
  const effectiveIsViewOnly =
    isViewOnly || isCurrentFormViewOnly || ownerDisabledState.disabled;
  const effectiveHideEntryForm = effectiveIsViewOnly ? true : hideEntryForm;
  const canOpenDashboard = !isFormHiddenForUser('dashboard', isAppOwner);
  const canOpenMyDashboard = !isFormHiddenForUser('myDashboard', isAppOwner);
  const canOpenAllRecords = !isFormHiddenForUser('allRecords', isAppOwner);
  const canOpenProjectsNav =
    Boolean(permissions.canManageProjects) && !isFormHiddenForUser('projects', isAppOwner);
  const canOpenUserDirectoryNav =
    Boolean(permissions.canViewUsers) && !isFormHiddenForUser('userDirectory', isAppOwner);
  const canOpenSecurityNav =
    Boolean(permissions.canViewUsers) && !isFormHiddenForUser('security', isAppOwner);

  const canOpenDirectory =
    canAccessForm(profile, 'directory') && !isFormHiddenForUser('directory', isAppOwner);
  const canOpenLandRecords =
    canAccessForm(profile, 'landRecords') && !isFormHiddenForUser('landRecords', isAppOwner);
  const canOpenLocationDirectory =
    canAccessForm(profile, 'locationDirectory') &&
    !isFormHiddenForUser('locationDirectory', isAppOwner);
  const canOpenKharifCropSurvey =
    canAccessForm(profile, 'kharifCropSurvey') &&
    !isFormHiddenForUser('kharifCropSurvey', isAppOwner);
  const canOpenRabiCropSurvey =
    canAccessForm(profile, 'rabiCropSurvey') &&
    !isFormHiddenForUser('rabiCropSurvey', isAppOwner);
  const canOpenZaidCropSurvey =
    canAccessForm(profile, 'zaidCropSurvey') &&
    !isFormHiddenForUser('zaidCropSurvey', isAppOwner);
  const canOpenTempForms =
    canAccessForm(profile, 'tempForms') && !isFormHiddenForUser('tempForms', isAppOwner);
  const canOpenFinanceGrants =
    canAccessForm(profile, 'financeGrants') && !isFormHiddenForUser('financeGrants', isAppOwner);
  const canOpenFinanceMasters =
    canAccessForm(profile, 'financeMasters') &&
    !isFormHiddenForUser('financeMasters', isAppOwner);
  const canOpenFinanceBudgets =
    canAccessForm(profile, 'financeBudgets') &&
    !isFormHiddenForUser('financeBudgets', isAppOwner);
  const canOpenFinanceExpenses =
    canAccessForm(profile, 'financeExpenses') &&
    !isFormHiddenForUser('financeExpenses', isAppOwner);
  const canOpenFinanceBeneficiaryAccounts =
    canAccessForm(profile, 'financeBeneficiaryAccounts') &&
    !isFormHiddenForUser('financeBeneficiaryAccounts', isAppOwner);
  const canOpenFinanceVendorAccounts =
    canAccessForm(profile, 'financeVendorAccounts') &&
    !isFormHiddenForUser('financeVendorAccounts', isAppOwner);
  const canOpenFinanceCostCentres =
    canAccessForm(profile, 'financeCostCentres') &&
    !isFormHiddenForUser('financeCostCentres', isAppOwner);
  const canOpenFinanceWorkOrders =
    canAccessForm(profile, 'financeWorkOrders') &&
    !isFormHiddenForUser('financeWorkOrders', isAppOwner);
  const canOpenFinancePurchaseOrders =
    canAccessForm(profile, 'financePurchaseOrders') &&
    !isFormHiddenForUser('financePurchaseOrders', isAppOwner);
  const financeModuleCount =
    (canOpenFinanceGrants ? 1 : 0) +
    (canOpenFinanceMasters ? 1 : 0) +
    (canOpenFinanceCostCentres ? 1 : 0) +
    (canOpenFinanceBudgets ? 1 : 0) +
    (canOpenFinanceExpenses ? 1 : 0) +
    (canOpenFinanceBeneficiaryAccounts ? 1 : 0) +
    (canOpenFinanceVendorAccounts ? 1 : 0) +
    (canOpenFinanceWorkOrders ? 1 : 0) +
    (canOpenFinancePurchaseOrders ? 1 : 0);

  const canOpenInventoryGodowns =
    canAccessForm(profile, 'inventoryGodowns') &&
    !isFormHiddenForUser('inventoryGodowns', isAppOwner);
  const canOpenInventoryCatalog =
    canAccessForm(profile, 'inventoryCatalog') &&
    !isFormHiddenForUser('inventoryCatalog', isAppOwner);
  const canOpenInventoryTransfers =
    canAccessForm(profile, 'inventoryTransfers') &&
    !isFormHiddenForUser('inventoryTransfers', isAppOwner);
  const canOpenInventoryAllocations =
    canAccessForm(profile, 'inventoryAllocations') &&
    !isFormHiddenForUser('inventoryAllocations', isAppOwner);
  const canOpenInventoryReports =
    canAccessForm(profile, 'inventoryReports') &&
    !isFormHiddenForUser('inventoryReports', isAppOwner);
  const inventoryModuleCount =
    (canOpenInventoryGodowns ? 1 : 0) +
    (canOpenInventoryCatalog ? 1 : 0) +
    (canOpenInventoryTransfers ? 1 : 0) +
    (canOpenInventoryAllocations ? 1 : 0) +
    (canOpenInventoryReports ? 1 : 0);
  const visiblePredefinedTabs = tabs
    .slice(2)
    .map((tab) => ({ tab, formNumber: tab.formNumber ?? 0 }))
    .filter(({ tab }) => canAccessForm(profile, tab.id) && !isFormHiddenForUser(tab.id, isAppOwner));

  const categorizablePredefinedItems: CategorizableFormItem[] = [
    ...(canOpenDirectory
      ? [
          {
            key: 'directory',
            label: 'Beneficiary Register',
            icon: Users,
            kind: 'master' as const,
            tabId: 'directory',
          },
        ]
      : []),
    ...(canOpenLandRecords
      ? [
          {
            key: 'landRecords',
            label: 'Land Records Detail',
            icon: Layers,
            kind: 'master' as const,
            tabId: 'landRecords',
          },
        ]
      : []),
    ...(canOpenLocationDirectory
      ? [
          {
            key: 'locationDirectory',
            label: 'Location Directory',
            icon: MapPinned,
            kind: 'master' as const,
            tabId: 'locationDirectory',
          },
        ]
      : []),
    ...DYNAMIC_CONSOLE_THEMES.flatMap((theme) =>
      theme.forms
        .filter(
          (form) =>
            canAccessForm(profile, `cra:${form.key}`) &&
            !isFormHiddenForUser(`cra:${form.key}`, isAppOwner)
        )
        .map((form) => ({
          key: `cra:${form.key}`,
          label: form.label,
          icon:
            form.key === 'soil_health_card_reports'
              ? FileText
              : form.key === 'mixed_intercropping'
                ? Wheat
                : form.key === ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY
                  ? Leaf
                  : Sprout,
          kind: 'predefined' as const,
          tabId: 'cra',
          craTheme: theme.label,
          craFormKey: form.key,
        }))
    ),
    ...visiblePredefinedTabs.map(({ tab, formNumber }) => ({
      key: tab.id,
      label:
        tab.id === 'sprinkler' || formNumber <= 0
          ? tab.label
          : `Form ${formNumber}: ${tab.label}`,
      icon: tab.icon,
      kind: 'predefined' as const,
      tabId: tab.id,
    })),
    ...(canOpenKharifCropSurvey
      ? [
          {
            key: 'kharifCropSurvey',
            label: 'Kharif Crop & Area Survey',
            icon: ClipboardList,
            kind: 'predefined' as const,
            tabId: 'kharifCropSurvey',
          },
        ]
      : []),
    ...(canOpenRabiCropSurvey
      ? [
          {
            key: 'rabiCropSurvey',
            label: 'Rabi Crop & Area Survey',
            icon: ClipboardList,
            kind: 'predefined' as const,
            tabId: 'rabiCropSurvey',
          },
        ]
      : []),
    ...(canOpenZaidCropSurvey
      ? [
          {
            key: 'zaidCropSurvey',
            label: 'Zaid Crop & Area Survey',
            icon: ClipboardList,
            kind: 'predefined' as const,
            tabId: 'zaidCropSurvey',
          },
        ]
      : []),
  ];

  const favoriteCandidateItems: CategorizableFormItem[] = [
    ...categorizablePredefinedItems,
    ...(canOpenFinanceGrants
      ? [
          {
            key: 'financeGrants',
            label: 'Grants & Fund Receipts',
            icon: Landmark,
            kind: 'predefined' as const,
            tabId: 'financeGrants',
          },
        ]
      : []),
    ...(canOpenFinanceMasters
      ? [
          {
            key: 'financeMasters',
            label: 'Head, Sub-Head & Activity Setup',
            icon: FolderTree,
            kind: 'predefined' as const,
            tabId: 'financeMasters',
          },
        ]
      : []),
    ...(canOpenFinanceCostCentres
      ? [
          {
            key: 'financeCostCentres',
            label: 'Cost Categories & Centres',
            icon: GitBranch,
            kind: 'predefined' as const,
            tabId: 'financeCostCentres',
          },
        ]
      : []),
    ...(canOpenFinanceBudgets
      ? [
          {
            key: 'financeBudgets',
            label: 'Budget Master',
            icon: PieChart,
            kind: 'predefined' as const,
            tabId: 'financeBudgets',
          },
        ]
      : []),
    ...(canOpenFinanceExpenses
      ? [
          {
            key: 'financeExpenses',
            label: 'Expense Entry',
            icon: Receipt,
            kind: 'predefined' as const,
            tabId: 'financeExpenses',
          },
        ]
      : []),
    ...(canOpenFinanceBeneficiaryAccounts
      ? [
          {
            key: 'financeBeneficiaryAccounts',
            label: 'Beneficiary Account',
            icon: CreditCard,
            kind: 'predefined' as const,
            tabId: 'financeBeneficiaryAccounts',
          },
        ]
      : []),
    ...(canOpenFinanceVendorAccounts
      ? [
          {
            key: 'financeVendorAccounts',
            label: 'Vendor Accounts',
            icon: Store,
            kind: 'predefined' as const,
            tabId: 'financeVendorAccounts',
          },
        ]
      : []),
    ...(canOpenFinanceWorkOrders
      ? [
          {
            key: 'financeWorkOrders',
            label: 'Work Order Book',
            icon: ClipboardList,
            kind: 'predefined' as const,
            tabId: 'financeWorkOrders',
          },
        ]
      : []),
    ...(canOpenFinancePurchaseOrders
      ? [
          {
            key: 'financePurchaseOrders',
            label: 'Purchase Order Book',
            icon: ShoppingCart,
            kind: 'predefined' as const,
            tabId: 'financePurchaseOrders',
          },
        ]
      : []),
    ...(canOpenInventoryGodowns
      ? [
          {
            key: 'inventoryGodowns',
            label: 'Godown & Store Master',
            icon: Warehouse,
            kind: 'predefined' as const,
            tabId: 'inventoryGodowns',
          },
        ]
      : []),
    ...(canOpenInventoryCatalog
      ? [
          {
            key: 'inventoryCatalog',
            label: 'Item & Asset Catalog (Inward)',
            icon: Package,
            kind: 'predefined' as const,
            tabId: 'inventoryCatalog',
          },
        ]
      : []),
    ...(canOpenInventoryTransfers
      ? [
          {
            key: 'inventoryTransfers',
            label: 'Stock & Asset Transfer',
            icon: ArrowLeftRight,
            kind: 'predefined' as const,
            tabId: 'inventoryTransfers',
          },
        ]
      : []),
    ...(canOpenInventoryAllocations
      ? [
          {
            key: 'inventoryAllocations',
            label: 'Village & Beneficiary Allocation',
            icon: HandHeart,
            kind: 'predefined' as const,
            tabId: 'inventoryAllocations',
          },
        ]
      : []),
    ...(canOpenInventoryReports
      ? [
          {
            key: 'inventoryReports',
            label: 'Stock & Asset Ledger Reports',
            icon: ClipboardList,
            kind: 'predefined' as const,
            tabId: 'inventoryReports',
          },
        ]
      : []),
  ];

  const coreSystemCount =
    (canOpenDashboard ? 1 : 0) +
    (canOpenLocationDirectory ? 1 : 0) +
    (canOpenAllRecords ? 1 : 0) +
    (canOpenProjectsNav ? 1 : 0) +
    (canOpenUserDirectoryNav ? 1 : 0) +
    (canOpenSecurityNav ? 1 : 0);

  const villageScopeLabel =
    profile.role === 'field_worker' && profile.assignedVillages.length > 0
      ? `Edit: ${profile.assignedVillages.length} Village${profile.assignedVillages.length > 1 ? 's' : ''}`
      : permissions.canViewAllVillages || profile.assignedVillages.length === 0
        ? 'All Villages'
        : `${profile.assignedVillages.length} Village${profile.assignedVillages.length > 1 ? 's' : ''}`;

  return (
    <div
      data-ui-shell="true"
      className="h-screen w-screen bg-slate-100 flex flex-col overflow-hidden font-sans text-slate-800"
    >
      {/* Static & Interactive Top Portal Header */}
      <PortalTopBanner
        domainData={domainData}
        geoFilters={geoFilters}
        onChangeGeoFilters={handleChangeGeoFilters}
        canManageProjects={Boolean(permissions.canManageProjects)}
        onOpenProjectsManager={() => setActiveTab('projects')}
        activeTab={activeTab}
        activeTempFormId={selectedTempFormId}
        tempFormInitialMode={tempFormInitialMode}
        predefinedItems={categorizablePredefinedItems}
        favoriteCandidateItems={favoriteCandidateItems}
        tempForms={canOpenTempForms ? activeScopedTempForms : []}
        canDesignTempForms={Boolean(permissions.canDesignTempForms)}
        allowedThemes={profile.role === 'admin' ? undefined : profile.assignedThemes}
        currentUserUid={profile.uid}
        workspaceOwnerUid={tenantAdminUid || profile.uid}
        onSelectTab={(tabId) => handleOpenFormTab(tabId)}
        onOpenTempForm={(formId) => openTempFormsSection('fill', formId)}
        onDesignNewTempForm={() => {
          openTempFormsSection('design', null);
        }}
        activeCraSelection={activeCraSelection}
        onOpenCraRelatedForm={handleOpenCraRelatedForm}
      />

      {/* Workspace Body: Sidebar + Main Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Sidebar Navigation */}
      <aside
        ref={sidebarAsideRef}
        data-ui-sidebar="true"
        className="w-64 bg-[#99B1FF] text-slate-900 flex flex-col shrink-0 h-full border-r border-[#7894F2]"
      >
        <div className="p-5 border-b border-[#7894F2]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 border border-blue-700 flex items-center justify-center text-white font-bold shadow-xs">
              <Sprout className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                Integrated MIS Portal
              </h1>
              <p className="text-[10px] text-slate-700 font-semibold tracking-widest uppercase mt-0.5">
                RBAC Portal v3.0
              </p>
            </div>
          </div>

          {/* Signed-in User Role Card */}
          <div className="mt-4 p-3 rounded-lg bg-white/65 border border-[#7894F2] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 truncate">
                {profile.displayName || profile.email}
              </span>
            </div>
            <p className="text-[10px] text-slate-600 truncate">{profile.email}</p>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${roleMeta.badgeColor}`}
                title={
                  activeScopedAssignment
                    ? `Active Scoped Role for ${
                        activeScopedAssignment.projectName ||
                        activeProject?.name ||
                        activeScopedAssignment.organizationName ||
                        activeOrganization?.name ||
                        'selected scope'
                      }: ${roleMeta.label}`
                    : roleMeta.description
                }
              >
                {roleMeta.shortLabel}
                {activeScopedAssignment ? ' · Scoped' : ''}
              </span>
              {isViewOnly && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border bg-amber-100 text-amber-900 border-amber-300">
                  <Eye className="w-2.5 h-2.5" />
                  View Only
                </span>
              )}
              <span
                className="inline-flex items-center gap-1 text-[10px] text-slate-800 bg-white/80 px-2 py-0.5 rounded border border-[#7894F2]"
                title={
                  profile.role === 'field_worker' && profile.assignedVillages.length > 0
                    ? `Can view all project villages. Editable villages: ${profile.assignedVillages.join(', ')}`
                    : villageScopeLabel
                }
              >
                <MapPin className="w-2.5 h-2.5 text-slate-600" />
                {villageScopeLabel}
              </span>
              {userAssignedProjectIds && userAssignedProjectIds.length > 0 && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] text-slate-800 bg-white/80 px-2 py-0.5 rounded border border-[#7894F2]"
                  title={`Assigned to ${userAssignedProjectIds.length} project(s)`}
                >
                  <FolderKanban className="w-2.5 h-2.5 text-blue-700 shrink-0" />
                  <span>
                    {userAssignedProjectIds.length}{' '}
                    {userAssignedProjectIds.length === 1 ? 'Project' : 'Projects'}
                  </span>
                </span>
              )}
              {(activeOrganization ||
                (userAssignedOrganizationIds && userAssignedOrganizationIds.length > 1) ||
                profile.organizationName) && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] text-slate-800 bg-white/80 px-2 py-0.5 rounded border border-[#7894F2] max-w-full truncate"
                  title={
                    activeOrganization
                      ? `Active Organization: ${activeOrganization.name}`
                      : userAssignedOrganizationIds && userAssignedOrganizationIds.length > 1
                        ? `Assigned to ${userAssignedOrganizationIds.length} organizations`
                        : `Isolated Organization: ${profile.organizationName}`
                  }
                >
                  <Building2 className="w-2.5 h-2.5 text-amber-700 shrink-0" />
                  <span className="truncate">
                    {activeOrganization?.name ||
                      (userAssignedOrganizationIds && userAssignedOrganizationIds.length > 1
                        ? `${userAssignedOrganizationIds.length} Organizations`
                        : profile.organizationName)}
                  </span>
                </span>
              )}
            </div>

            {/* Dual Workspace Mode Switcher: Own Admin Account <-> Assigned Role */}
            {assignedInvitation && assignedRoleMeta && !isAppOwner && (
              <div className="pt-2 mt-2 border-t border-[#7894F2] space-y-1.5">
                <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-600">
                  <ArrowLeftRight className="w-2.5 h-2.5" />
                  <span>Workspace Mode</span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={switchingAccountMode || isInOwnAdminMode}
                    onClick={() => void handleWorkspaceModeSwitch('own_admin')}
                    className={`px-2 py-1.5 rounded text-[10px] font-bold transition truncate ${
                      isInOwnAdminMode
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-white/80 text-slate-800 border border-[#7894F2] hover:bg-white'
                    }`}
                    title={
                      profile.hasOwnAdminAccount
                        ? 'Switch to your Own Account (Admin · Full Access)'
                        : 'Create your Own Account (Admin · Full Access)'
                    }
                  >
                    {profile.hasOwnAdminAccount ? 'Own Admin' : '+ Own Admin'}
                  </button>
                  <button
                    type="button"
                    disabled={switchingAccountMode || !isInOwnAdminMode}
                    onClick={() => void handleWorkspaceModeSwitch('assigned_role')}
                    className={`px-2 py-1.5 rounded text-[10px] font-bold transition truncate ${
                      !isInOwnAdminMode
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'bg-white/80 text-slate-800 border border-[#7894F2] hover:bg-white'
                    }`}
                    title={`Switch to Assigned Role: ${assignedRoleMeta.label}`}
                  >
                    {assignedRoleMeta.shortLabel}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Navigation list */}
        <nav
          ref={sidebarNavRef}
          onScroll={updateSidebarFlyoutPosition}
          className="flex-1 py-2 overflow-y-auto space-y-1.5"
        >
          {/* Platform Owner Console — Strictly SUPER_ADMIN Only */}
          {isAppOwner && (
            <div className="px-2.5">
              <button
                type="button"
                data-ui-sidebar-active={activeTab === 'ownerPanel' ? 'true' : undefined}
                onClick={() => {
                  setActiveTab('ownerPanel');
                  setActiveSidebarFlyout(null);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                  activeTab === 'ownerPanel'
                    ? 'bg-slate-900 border-slate-950 text-white shadow-sm'
                    : 'border-indigo-400 bg-indigo-50/90 text-slate-900 hover:bg-indigo-100/90'
                }`}
                title="Platform Owner Console — SUPER_ADMIN Exclusive"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Shield
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeTab === 'ownerPanel' ? 'text-amber-300' : 'text-indigo-700'
                    }`}
                  />
                  <span className="text-[11px] leading-tight font-bold truncate">Owner Panel</span>
                </span>
                <span
                  className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-bold uppercase tracking-wider shrink-0 ${
                    activeTab === 'ownerPanel'
                      ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                      : 'bg-slate-900 text-amber-300'
                  }`}
                >
                  OWNER
                </span>
              </button>
            </div>
          )}

          {/* Standalone Entry: My Dashboard (Above Core Systems) */}
          {canOpenMyDashboard && (
            <div className="px-2.5">
              <button
                type="button"
                data-ui-sidebar-active={activeTab === 'myDashboard' ? 'true' : undefined}
                onClick={() => {
                  setActiveTab('myDashboard');
                  setActiveSidebarFlyout(null);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                  activeTab === 'myDashboard'
                    ? 'bg-blue-600 border-blue-700 text-white shadow-sm'
                    : 'border-[#7894F2] bg-white/60 text-slate-900 hover:bg-white/85'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <BarChart3
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeTab === 'myDashboard' ? 'text-white' : 'text-blue-800'
                    }`}
                  />
                  <span className="text-[11px] leading-tight font-bold truncate">My Dashboard</span>
                </span>
                <span
                  className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-semibold shrink-0 ${
                    activeTab === 'myDashboard'
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-slate-800 border border-[#7894F2]/60'
                  }`}
                >
                  BI
                </span>
              </button>
            </div>
          )}

          {/* CATEGORY 1: Core Systems (Forms open on right side) */}
          {coreSystemCount > 0 && (
          <div className="px-2.5">
            <div className="rounded-lg border border-[#7894F2] bg-white/60 overflow-hidden">
              <button
                ref={(el) => {
                  sidebarCategoryTriggerRefs.current.core = el;
                }}
                type="button"
                data-ui-sidebar-active={
                  activeSidebarFlyout === 'core' ||
                  ([
                    'dashboard',
                    'locationDirectory',
                    'allRecords',
                    'projects',
                    'userDirectory',
                    'security',
                  ] as ActiveTab[]).includes(activeTab)
                    ? 'true'
                    : undefined
                }
                onClick={() => setActiveSidebarFlyout((prev) => (prev === 'core' ? null : 'core'))}
                aria-expanded={activeSidebarFlyout === 'core'}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors ${
                  activeSidebarFlyout === 'core'
                    ? 'bg-blue-600 text-white'
                    : ([
                        'dashboard',
                        'locationDirectory',
                        'allRecords',
                        'projects',
                        'userDirectory',
                        'security',
                      ] as ActiveTab[]).includes(activeTab)
                      ? 'bg-blue-600/15 text-slate-950'
                      : 'text-slate-900 hover:bg-white/80'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <LayoutDashboard
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeSidebarFlyout === 'core' ? 'text-white' : 'text-blue-800'
                    }`}
                  />
                  <span className="text-[11px] leading-tight font-bold truncate">Core Systems</span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  <span
                    className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-semibold ${
                      activeSidebarFlyout === 'core'
                        ? 'bg-blue-700 text-white'
                        : 'bg-blue-900/10 text-slate-800'
                    }`}
                  >
                    {coreSystemCount}
                  </span>
                  <ChevronRight
                    className={`w-3 h-3 transition-transform ${
                      activeSidebarFlyout === 'core'
                        ? 'text-white translate-x-0.5'
                        : 'text-slate-600'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
          )}

          {/* CATEGORY 2: Baseline & Household Data (Forms open on right side) */}
          {(canOpenDirectory || canOpenLandRecords) && (
            <div className="px-2.5">
              <div className="rounded-lg border border-[#7894F2] bg-white/60 overflow-hidden">
                <button
                  ref={(el) => {
                    sidebarCategoryTriggerRefs.current.baseline = el;
                  }}
                  type="button"
                  data-ui-sidebar-active={
                    activeSidebarFlyout === 'baseline' ||
                    activeTab === 'directory' ||
                    activeTab === 'landRecords'
                      ? 'true'
                      : undefined
                  }
                  onClick={() =>
                    setActiveSidebarFlyout((prev) => (prev === 'baseline' ? null : 'baseline'))
                  }
                  aria-expanded={activeSidebarFlyout === 'baseline'}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors ${
                    activeSidebarFlyout === 'baseline'
                      ? 'bg-blue-600 text-white'
                      : activeTab === 'directory' || activeTab === 'landRecords'
                        ? 'bg-blue-600/15 text-slate-950'
                        : 'text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Users
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeSidebarFlyout === 'baseline' ? 'text-white' : 'text-blue-800'
                      }`}
                    />
                    <span className="text-[11px] leading-tight font-bold truncate">Baseline &amp; Household Data</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-semibold ${
                        activeSidebarFlyout === 'baseline'
                          ? 'bg-blue-700 text-white'
                          : 'bg-blue-900/10 text-slate-800'
                      }`}
                    >
                      {(canOpenDirectory ? 1 : 0) + (canOpenLandRecords ? 1 : 0)}
                    </span>
                    <ChevronRight
                      className={`w-3 h-3 transition-transform ${
                        activeSidebarFlyout === 'baseline'
                          ? 'text-white translate-x-0.5'
                          : 'text-slate-600'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* CATEGORY 3: Pre-defined Forms (Forms open on right side) */}
          {visiblePredefinedTabs.length > 0 && (
            <div className="px-2.5">
              <div className="rounded-lg border border-[#7894F2] bg-white/60 overflow-hidden">
                <button
                  ref={(el) => {
                    sidebarCategoryTriggerRefs.current.predefined = el;
                  }}
                  type="button"
                  data-ui-sidebar-active={
                    activeSidebarFlyout === 'predefined' ||
                    visiblePredefinedTabs.some(({ tab }) => tab.id === activeTab)
                      ? 'true'
                      : undefined
                  }
                  onClick={() =>
                    setActiveSidebarFlyout((prev) => (prev === 'predefined' ? null : 'predefined'))
                  }
                  aria-expanded={activeSidebarFlyout === 'predefined'}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors ${
                    activeSidebarFlyout === 'predefined'
                      ? 'bg-blue-600 text-white'
                      : visiblePredefinedTabs.some(({ tab }) => tab.id === activeTab)
                        ? 'bg-blue-600/15 text-slate-950'
                        : 'text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ClipboardList
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeSidebarFlyout === 'predefined' ? 'text-white' : 'text-blue-800'
                      }`}
                    />
                    <span className="text-[11px] leading-tight font-bold truncate">Pre-defined Forms</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-semibold ${
                        activeSidebarFlyout === 'predefined'
                          ? 'bg-blue-700 text-white'
                          : 'bg-blue-900/10 text-slate-800'
                      }`}
                    >
                      {visiblePredefinedTabs.length}
                    </span>
                    <ChevronRight
                      className={`w-3 h-3 transition-transform ${
                        activeSidebarFlyout === 'predefined'
                          ? 'text-white translate-x-0.5'
                          : 'text-slate-600'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* CATEGORY 4: Temporary Forms (Forms open on right side) */}
          {canOpenTempForms && (
            <div className="px-2.5">
              <div className="rounded-lg border border-[#7894F2] bg-white/60 overflow-hidden">
                <button
                  ref={(el) => {
                    sidebarCategoryTriggerRefs.current.temporary = el;
                  }}
                  type="button"
                  data-ui-sidebar-active={
                    activeSidebarFlyout === 'temporary' || activeTab === 'tempForms'
                      ? 'true'
                      : undefined
                  }
                  onClick={() =>
                    setActiveSidebarFlyout((prev) => (prev === 'temporary' ? null : 'temporary'))
                  }
                  aria-expanded={activeSidebarFlyout === 'temporary'}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors ${
                    activeSidebarFlyout === 'temporary'
                      ? 'bg-blue-600 text-white'
                      : activeTab === 'tempForms'
                        ? 'bg-blue-600/15 text-slate-950'
                        : 'text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FilePlus2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeSidebarFlyout === 'temporary' ? 'text-white' : 'text-blue-800'
                      }`}
                    />
                    <span className="text-[11px] leading-tight font-bold truncate">Create Own Forms</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-semibold ${
                        activeSidebarFlyout === 'temporary'
                          ? 'bg-blue-700 text-white'
                          : 'bg-blue-900/10 text-slate-800'
                      }`}
                    >
                      {activeScopedTempForms.length}
                    </span>
                    <ChevronRight
                      className={`w-3 h-3 transition-transform ${
                        activeSidebarFlyout === 'temporary'
                          ? 'text-white translate-x-0.5'
                          : 'text-slate-600'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* CATEGORY 5: Finance Management (Sub-categories open on right side) */}
          {financeModuleCount > 0 && (
            <div className="px-2.5">
              <div className="rounded-lg border border-[#7894F2] bg-white/60 overflow-hidden">
                <button
                  ref={(el) => {
                    sidebarCategoryTriggerRefs.current.finance = el;
                  }}
                  type="button"
                  data-ui-sidebar-active={
                    activeSidebarFlyout === 'finance' ||
                    activeTab === 'financeGrants' ||
                    activeTab === 'financeMasters' ||
                    activeTab === 'financeCostCentres' ||
                    activeTab === 'financeBudgets' ||
                    activeTab === 'financeExpenses' ||
                    activeTab === 'financeBeneficiaryAccounts' ||
                    activeTab === 'financeVendorAccounts' ||
                    activeTab === 'financeWorkOrders' ||
                    activeTab === 'financePurchaseOrders'
                      ? 'true'
                      : undefined
                  }
                  onClick={() =>
                    setActiveSidebarFlyout((prev) => (prev === 'finance' ? null : 'finance'))
                  }
                  aria-expanded={activeSidebarFlyout === 'finance'}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors ${
                    activeSidebarFlyout === 'finance'
                      ? 'bg-blue-600 text-white'
                      : activeTab === 'financeGrants' ||
                          activeTab === 'financeMasters' ||
                          activeTab === 'financeCostCentres' ||
                          activeTab === 'financeBudgets' ||
                          activeTab === 'financeExpenses' ||
                          activeTab === 'financeBeneficiaryAccounts' ||
                          activeTab === 'financeVendorAccounts' ||
                          activeTab === 'financeWorkOrders' ||
                          activeTab === 'financePurchaseOrders'
                        ? 'bg-blue-600/15 text-slate-950'
                        : 'text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Wallet
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeSidebarFlyout === 'finance' ? 'text-white' : 'text-blue-800'
                      }`}
                    />
                    <span className="text-[11px] leading-tight font-bold truncate">Finance Management</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-semibold ${
                        activeSidebarFlyout === 'finance'
                          ? 'bg-blue-700 text-white'
                          : 'bg-blue-900/10 text-slate-800'
                      }`}
                    >
                      {financeModuleCount}
                    </span>
                    <ChevronRight
                      className={`w-3 h-3 transition-transform ${
                        activeSidebarFlyout === 'finance'
                          ? 'text-white translate-x-0.5'
                          : 'text-slate-600'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          )}
          {/* CATEGORY 6: Inventory & Assets (Below Finance Management, opens on right side) */}
          {inventoryModuleCount > 0 && (
            <div className="px-2.5">
              <div className="rounded-lg border border-[#7894F2] bg-white/60 overflow-hidden">
                <button
                  ref={(el) => {
                    sidebarCategoryTriggerRefs.current.inventory = el;
                  }}
                  type="button"
                  data-ui-sidebar-active={
                    activeSidebarFlyout === 'inventory' ||
                    activeTab === 'inventoryGodowns' ||
                    activeTab === 'inventoryCatalog' ||
                    activeTab === 'inventoryTransfers' ||
                    activeTab === 'inventoryAllocations' ||
                    activeTab === 'inventoryReports'
                      ? 'true'
                      : undefined
                  }
                  onClick={() =>
                    setActiveSidebarFlyout((prev) =>
                      prev === 'inventory' ? null : 'inventory'
                    )
                  }
                  aria-expanded={activeSidebarFlyout === 'inventory'}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors ${
                    activeSidebarFlyout === 'inventory'
                      ? 'bg-blue-600 text-white'
                      : activeTab === 'inventoryGodowns' ||
                          activeTab === 'inventoryCatalog' ||
                          activeTab === 'inventoryTransfers' ||
                          activeTab === 'inventoryAllocations' ||
                          activeTab === 'inventoryReports'
                        ? 'bg-blue-600/15 text-slate-950'
                        : 'text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Warehouse
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeSidebarFlyout === 'inventory' ? 'text-white' : 'text-blue-800'
                      }`}
                    />
                    <span className="text-[11px] leading-tight font-bold truncate">Inventory &amp; Assets</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[9px] leading-tight font-mono px-1.5 py-px rounded font-semibold ${
                        activeSidebarFlyout === 'inventory'
                          ? 'bg-blue-700 text-white'
                          : 'bg-blue-900/10 text-slate-800'
                      }`}
                    >
                      {inventoryModuleCount}
                    </span>
                    <ChevronRight
                      className={`w-3 h-3 transition-transform ${
                        activeSidebarFlyout === 'inventory'
                          ? 'text-white translate-x-0.5'
                          : 'text-slate-600'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          )}
        </nav>

        {/* Sidebar Footer */}
        <div
          data-ui-sidebar-footer="true"
          className="px-2.5 py-2 bg-[#99B1FF] border-t border-[#7894F2] space-y-1.5"
        >
          <button
            onClick={logout}
            className="w-full py-1.5 bg-white/75 hover:bg-white text-slate-900 border border-[#7894F2] rounded-lg text-[11px] leading-tight font-semibold transition-colors flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3 h-3" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Right-Side Flyout Panel for Clicked Left Sidebar Category */}
      {activeSidebarFlyout && (
        <div
          ref={sidebarFlyoutRef}
          style={{ top: `${sidebarFlyoutPos.top}px`, left: `${sidebarFlyoutPos.left}px` }}
          className="fixed z-50 w-72 max-w-[calc(100vw-16px)] bg-white text-slate-900 rounded-xl border border-[#7894F2] shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-24px)]"
        >
          <div className="px-4 py-2.5 bg-[#C6D9FC] border-b border-[#7894F2]/70 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">
                {activeSidebarFlyout === 'baseline' && 'Baseline & Household Data'}
                {activeSidebarFlyout === 'core' && 'Core Systems'}
                {activeSidebarFlyout === 'predefined' && 'Pre-defined Forms'}
                {activeSidebarFlyout === 'finance' && 'Finance Management'}
                {activeSidebarFlyout === 'inventory' && 'Inventory & Assets'}
                {activeSidebarFlyout === 'temporary' && 'Create Own Forms'}
              </div>
              <div className="text-[11px] text-slate-700">
                {activeSidebarFlyout === 'baseline' &&
                  `${(canOpenDirectory ? 1 : 0) + (canOpenLandRecords ? 1 : 0)} forms available`}
                {activeSidebarFlyout === 'core' && `${coreSystemCount} modules available`}
                {activeSidebarFlyout === 'predefined' &&
                  `${visiblePredefinedTabs.length} forms available`}
                {activeSidebarFlyout === 'finance' &&
                  `${financeModuleCount} finance modules available`}
                {activeSidebarFlyout === 'inventory' &&
                  `${inventoryModuleCount} inventory & asset modules`}
                {activeSidebarFlyout === 'temporary' &&
                  `${activeScopedTempForms.length} active ${
                    activeScopedTempForms.length === 1 ? 'form' : 'forms'
                  }`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveSidebarFlyout(null)}
              className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white/60 transition"
              aria-label="Close category menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-y-auto p-2 space-y-1 bg-white flex-1">
            {activeSidebarFlyout === 'baseline' && (
              <>
                {canOpenDirectory && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('directory')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'directory'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-medium truncate">Beneficiary Register</span>
                  </button>
                )}
                {canOpenLandRecords && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('landRecords')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'landRecords'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-medium truncate">Land Records Detail</span>
                  </button>
                )}
              </>
            )}

            {activeSidebarFlyout === 'core' && (
              <>
                {canOpenDashboard && tabs.slice(0, 1).map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => selectTabFromFlyout(tab.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">{tab.label}</span>
                    </button>
                  );
                })}

                {canOpenLocationDirectory && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('locationDirectory')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'locationDirectory'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <MapPinned className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-medium truncate">Location Directory</span>
                  </button>
                )}

                {canOpenAllRecords && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('allRecords')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'allRecords'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Table2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">All Form Records</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'allRecords'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {analytics.totals.totalFormEntries}
                    </span>
                  </button>
                )}

                {canOpenProjectsNav && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('projects')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'projects'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-medium truncate">
                      Organizations &amp; Projects
                    </span>
                  </button>
                )}

                {(canOpenUserDirectoryNav || canOpenSecurityNav) && (
                  <>
                    {canOpenUserDirectoryNav && (
                      <button
                        type="button"
                        onClick={() => selectTabFromFlyout('userDirectory')}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                          activeTab === 'userDirectory'
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-xs font-medium truncate">User Directory</span>
                      </button>
                    )}

                    {canOpenSecurityNav && (
                      <button
                        type="button"
                        onClick={() => selectTabFromFlyout('security')}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                          activeTab === 'security'
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <Shield className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-xs font-medium truncate">
                          {profile.role === 'project_manager'
                            ? 'Team & Field Workers'
                            : profile.role === 'team_member'
                              ? 'Team Directory & Audit Logs'
                              : profile.role === 'state_incharge'
                                ? 'Team & Role Access'
                                : 'Security & Team Access'}
                        </span>
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            {activeSidebarFlyout === 'predefined' &&
              visiblePredefinedTabs.map(({ tab, formNumber }) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => selectTabFromFlyout(tab.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-medium truncate">
                      {tab.id === 'sprinkler' || formNumber <= 0
                        ? tab.label
                        : `Form ${formNumber}: ${tab.label}`}
                    </span>
                  </button>
                );
              })}

            {activeSidebarFlyout === 'finance' && (
              <>
                {canOpenFinanceGrants && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeGrants')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeGrants'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Landmark className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        Grants &amp; Fund Receipts
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeGrants'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinanceGrants.length}
                    </span>
                  </button>
                )}

                {canOpenFinanceMasters && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeMasters')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeMasters'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <FolderTree className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        Head, Sub-Head &amp; Activity Setup
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeMasters'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinanceMasters.length}
                    </span>
                  </button>
                )}

                {canOpenFinanceCostCentres && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeCostCentres')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeCostCentres'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <GitBranch className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        Cost Categories &amp; Centres
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeCostCentres'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedCostCategories.length}/{orgScopedCostCentres.length}
                    </span>
                  </button>
                )}

                {canOpenFinanceBudgets && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeBudgets')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeBudgets'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <PieChart className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">Budget Master</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeBudgets'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinanceBudgets.length}
                    </span>
                  </button>
                )}

                {canOpenFinanceExpenses && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeExpenses')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeExpenses'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Receipt className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">Expense Entry</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeExpenses'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinanceExpenses.length}
                    </span>
                  </button>
                )}

                {canOpenFinanceBeneficiaryAccounts && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeBeneficiaryAccounts')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeBeneficiaryAccounts'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">Beneficiary Account</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeBeneficiaryAccounts'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinanceBeneficiaryAccounts.length}
                    </span>
                  </button>
                )}

                {canOpenFinanceVendorAccounts && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeVendorAccounts')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeVendorAccounts'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Store className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">Vendor Accounts</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeVendorAccounts'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinanceVendorAccounts.length}
                    </span>
                  </button>
                )}

                {canOpenFinanceWorkOrders && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financeWorkOrders')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financeWorkOrders'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">Work Order Book</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financeWorkOrders'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinanceWorkOrders.length}
                    </span>
                  </button>
                )}

                {canOpenFinancePurchaseOrders && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('financePurchaseOrders')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'financePurchaseOrders'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">Purchase Order Book</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'financePurchaseOrders'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedFinancePurchaseOrders.length}
                    </span>
                  </button>
                )}
              </>
            )}

            {activeSidebarFlyout === 'inventory' && (
              <>
                {canOpenInventoryGodowns && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('inventoryGodowns')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'inventoryGodowns'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Warehouse className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        1. Godown &amp; Store Master
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'inventoryGodowns'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedInventoryGodowns.length}
                    </span>
                  </button>
                )}

                {canOpenInventoryCatalog && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('inventoryCatalog')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'inventoryCatalog'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Package className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        2. Item &amp; Asset Catalog (Inward)
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'inventoryCatalog'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedInventoryItems.length}
                    </span>
                  </button>
                )}

                {canOpenInventoryTransfers && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('inventoryTransfers')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'inventoryTransfers'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        3. Stock &amp; Asset Transfer
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'inventoryTransfers'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedInventoryTransfers.length}
                    </span>
                  </button>
                )}

                {canOpenInventoryAllocations && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('inventoryAllocations')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'inventoryAllocations'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <HandHeart className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        4. Village &amp; Beneficiary Allocation
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'inventoryAllocations'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {orgScopedInventoryAllocations.length}
                    </span>
                  </button>
                )}

                {canOpenInventoryReports && (
                  <button
                    type="button"
                    onClick={() => selectTabFromFlyout('inventoryReports')}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'inventoryReports'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        5. Stock &amp; Asset Ledger Reports
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'inventoryReports'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      3
                    </span>
                  </button>
                )}
              </>
            )}

            {activeSidebarFlyout === 'temporary' && (
              <>
                <button
                  type="button"
                  onClick={() => selectTempFormFromFlyout('list', null)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                    activeTab === 'tempForms' && tempFormInitialMode === 'list'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="text-xs font-semibold">All Create Own Forms</span>
                </button>

                {(profile.role === 'admin' ||
                  profile.role === 'project_manager' ||
                  profile.role === 'state_incharge') && (
                  <button
                    type="button"
                    onClick={() => selectTempFormFromFlyout('archived', null)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'tempForms' && tempFormInitialMode === 'archived'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Archive className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-semibold truncate">Archived Forms</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                        activeTab === 'tempForms' && tempFormInitialMode === 'archived'
                          ? 'bg-amber-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {archivedScopedTempFormsCount}
                    </span>
                  </button>
                )}

                {permissions.canDesignTempForms && (
                  <button
                    type="button"
                    onClick={() => selectTempFormFromFlyout('design', null)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'tempForms' && tempFormInitialMode === 'design'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-xs font-semibold">Create New Form</span>
                  </button>
                )}

                {isAppOwner && (
                  <button
                    type="button"
                    onClick={() => selectTempFormFromFlyout('import', null)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === 'tempForms' && tempFormInitialMode === 'import'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-800 hover:bg-slate-100'
                    }`}
                    title="Owner Only: Upload .xlsx or .csv file to design a form"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-xs font-semibold truncate">
                        Upload Excel / CSV
                      </span>
                    </span>
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                      Owner
                    </span>
                  </button>
                )}

                {activeScopedTempForms.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-slate-500 italic border-t border-slate-100 mt-1">
                    {selectedHeaderProjectId
                      ? 'No active temporary forms for this project'
                      : 'No active temporary forms yet'}
                  </div>
                ) : (
                  <div className="pt-1.5 mt-1.5 border-t border-slate-200 space-y-1">
                    {activeScopedTempForms.map((tf) => {
                      const isSelected =
                        activeTab === 'tempForms' &&
                        tempFormInitialMode === 'fill' &&
                        selectedTempFormId === tf.id;
                      return (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => selectTempFormFromFlyout('fill', tf.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                            isSelected
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-800 hover:bg-slate-100'
                          }`}
                          title={tf.title}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span className="text-xs font-medium truncate">{tf.title}</span>
                          </span>
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              tf.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Header Bar */}
        <header
          data-ui-header="true"
          className="min-h-[38px] py-1.5 bg-[#99B1FF] text-slate-900 border-b border-[#7894F2] flex items-center justify-between gap-3 px-4 lg:px-6 shrink-0 overflow-x-auto"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="bg-white/75 text-slate-900 border border-[#7894F2] px-2 py-0.5 rounded text-[10px] leading-tight font-mono font-bold uppercase tracking-wider shrink-0">
              {activeTab === 'ownerPanel'
                ? 'SUPER_ADMIN'
                : activeTab === 'myDashboard'
                ? 'MY-DB'
                : activeTab === 'dashboard'
                  ? 'SYS-DB'
                : activeTab === 'directory'
                  ? 'CAT-01'
                  : activeTab === 'landRecords'
                    ? 'LAND-01'
                    : activeTab === 'locationDirectory'
                      ? 'LOC-DIR'
                      : activeTab === 'allRecords'
                        ? 'TBL-ALL'
                        : activeTab === 'projects'
                          ? 'PRJ-MGR'
                          : activeTab === 'tempForms'
                            ? 'TMP-FRM'
                            : activeTab === 'security'
                              ? 'SEC-RBAC'
                              : activeTab === 'userDirectory'
                                ? 'USR-DIR'
                                : activeTab === 'financeGrants'
                                  ? 'FIN-GRT'
                                  : activeTab === 'financeMasters'
                                    ? 'FIN-MST'
                                    : activeTab === 'financeBudgets'
                                      ? 'FIN-BDG'
                                      : activeTab === 'financeExpenses'
                                        ? 'FIN-EXP'
                                        : activeTab === 'financeBeneficiaryAccounts'
                                          ? 'FIN-ACC'
                                          : activeTab === 'financeVendorAccounts'
                                            ? 'FIN-VND'
                                            : activeTab === 'financeCostCentres'
                                              ? 'FIN-CST'
                                              : activeTab === 'financeWorkOrders'
                                                ? 'FIN-WO'
                                                : activeTab === 'financePurchaseOrders'
                                                  ? 'FIN-PO'
                                              : activeTab === 'inventoryGodowns'
                                                ? 'INV-GDW'
                                                : activeTab === 'inventoryCatalog'
                                                  ? 'INV-CAT'
                                                  : activeTab === 'inventoryTransfers'
                                                    ? 'INV-TRN'
                                                    : activeTab === 'inventoryAllocations'
                                                      ? 'INV-ALC'
                                                      : activeTab === 'inventoryReports'
                                                        ? 'INV-RPT'
                                                        : activeTab === 'cra'
                                                          ? 'CRA'
                                                          : activeTab === 'waterStorageStructure'
                                                            ? 'WHS'
                                                            : activeTab === 'swcWork'
                                                              ? 'SWC'
                                                              : `CRA-${String(tabs.find((t) => t.id === activeTab)?.formNumber ?? '').padStart(2, '0')}`}
            </span>
            <h2 className="text-sm font-bold leading-tight text-slate-900 truncate">
              {activeTab === 'ownerPanel' && 'Owner Panel — Platform Owner Console'}
              {activeTab === 'myDashboard' && 'My Dashboard — Self-Service Analytics & Report Builder'}
              {activeTab === 'dashboard' && 'System Dashboard & All Forms Summary'}
              {activeTab === 'directory' && 'Beneficiary Register'}
              {activeTab === 'landRecords' && 'Land Records Detail'}
              {activeTab === 'locationDirectory' &&
                'Location Directory (State, District, Tehsil, Block, Cluster, GP & Village)'}
              {activeTab === 'allRecords' && 'All Forms Tabular Records & Data Explorer'}
              {activeTab === 'projects' && 'Organizations, Projects & Tehsil/Block/Cluster/Village Setup'}
              {activeTab === 'tempForms' && 'Create Own Forms'}
              {activeTab === 'userDirectory' &&
                'User Directory — Registered Accounts & Pre-Authorized Role Invitations'}
              {activeTab === 'security' &&
                (profile.role === 'project_manager'
                  ? 'Team Members (Level 2.1) & Field Workers'
                  : profile.role === 'team_member'
                    ? 'Field Workers Management (L2.1 Delegated)'
                    : profile.role === 'state_incharge'
                      ? 'Team Members, Roles & Audit Logs'
                      : 'Security Levels, Users & Audit Logs')}
              {activeTab === 'cra' && (() => {
                const themeLabel = activeCraSelection?.theme || CRA_THEME_LABEL;
                const themeDef = DYNAMIC_CONSOLE_THEMES.find((t) => t.label === themeLabel);
                const formLabel = themeDef?.forms.find(
                  (f) => f.key === activeCraSelection?.formKey
                )?.label;
                return formLabel ? `${themeLabel} — ${formLabel}` : themeLabel;
              })()}
              {activeTab === 'trainings' && 'Form 2: Trainings & Meetings Record'}
              {activeTab === 'nutrition' && 'Form 3: Health & Nutrition Monitoring'}
              {activeTab === 'convergence' && 'Form 4: Convergence Project Records'}
              {activeTab === 'sprinkler' && 'Beneficiary Cash Contribution Register'}
              {activeTab === 'cropDemo' && 'Form 8: Comprehensive Crop Demo & Farmer Progress Sheet'}
              {activeTab === 'waterBudget' && WB_TEXT[waterBudgetLang].pageHeaderTitle}
              {activeTab === 'netPlan' && NP_TEXT[netPlanLang].pageHeaderTitle}
              {activeTab === 'rainfall' && 'Form 11: Daily Rainfall Measurement & Rain Gauge Log Sheet'}
              {activeTab === 'dugwell' &&
                'Form 12: Dugwell Groundwater Level Monitoring & Measurement Form'}
              {activeTab === 'waterStorageStructure' &&
                'Watershed Development — Water Storage Structure (WHS) Details'}
              {activeTab === 'swcWork' &&
                'Watershed Development — Soil & Water Conservation (SWC) Works'}
              {activeTab === 'cropCutting' &&
                'Form 13: Crop Cutting Data (Demo vs Control Plot)'}
              {activeTab === 'kharifCropSurvey' && 'Surveys — Kharif Crop & Area Survey'}
              {activeTab === 'rabiCropSurvey' && 'Surveys — Rabi Crop & Area Survey'}
              {activeTab === 'zaidCropSurvey' && 'Surveys — Zaid Crop & Area Survey'}
              {activeTab === 'financeGrants' && 'Finance Management — Grants & Fund Receipts'}
              {activeTab === 'financeMasters' &&
                'Finance Management — Budget Head, Sub-Head & Activity Master'}
              {activeTab === 'financeCostCentres' &&
                'Finance Management — Cost Category & Cost Centre Master (Tally Style)'}
              {activeTab === 'financeBudgets' && 'Finance Management — Budget Master'}
              {activeTab === 'financeExpenses' && 'Finance Management — Expense Entry'}
              {activeTab === 'financeBeneficiaryAccounts' &&
                'Finance Management — Beneficiary Account'}
              {activeTab === 'financeVendorAccounts' && 'Finance Management — Vendor Accounts'}
              {activeTab === 'financeWorkOrders' && 'Finance Management — Work Order Book'}
              {activeTab === 'financePurchaseOrders' && 'Finance Management — Purchase Order Book'}
              {activeTab === 'inventoryGodowns' &&
                'Inventory & Assets — Godown & Store Master'}
              {activeTab === 'inventoryCatalog' &&
                'Inventory & Assets — Item & Asset Catalog (Stock Inward)'}
              {activeTab === 'inventoryTransfers' &&
                'Inventory & Assets — Stock & Asset Transfer (Shifting)'}
              {activeTab === 'inventoryAllocations' &&
                'Inventory & Assets — Village & Beneficiary Allocation'}
              {activeTab === 'inventoryReports' &&
                'Inventory & Assets — Stock & Asset Ledger Reports'}
            </h2>
            {activeOrganization && (
              <span
                className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/75 text-slate-900 border border-[#7894F2] text-[10px] leading-tight font-semibold shrink-0 max-w-[180px]"
                title={`All records and forms are strictly isolated to ${activeOrganization.name}`}
              >
                <Building2 className="w-3 h-3 text-amber-700 shrink-0" />
                <span className="truncate">{activeOrganization.name}</span>
              </span>
            )}
            {selectedProjectObj && (
              <span
                className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/75 text-slate-900 border border-[#7894F2] text-[10px] leading-tight font-semibold shrink-0 max-w-[180px]"
                title={`Project data strictly isolated to ${selectedProjectObj.name}`}
              >
                <FolderKanban className="w-3 h-3 text-emerald-700 shrink-0" />
                <span className="truncate">{selectedProjectObj.name}</span>
              </span>
            )}
          </div>

          {/* Header Controls & Role Indicator */}
          <div className="flex items-center gap-1.5 text-xs shrink-0">
            <button
              type="button"
              onClick={() => {
                void loadMasterData();
                void loadSidebarTempForms();
                void loadProjectsAndLocations();
              }}
              disabled={dataLoading}
              className="px-2.5 py-1 bg-white/75 hover:bg-white disabled:opacity-60 text-slate-900 border border-[#7894F2] text-xs leading-4 font-semibold rounded transition flex items-center gap-1 whitespace-nowrap"
              title="Refresh live data from Cloud Database"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <span
              className={`px-2 py-0.5 rounded border text-[10px] leading-4 font-bold whitespace-nowrap ${roleMeta.badgeColor}`}
              title={
                activeScopedAssignment
                  ? `Scoped Role for ${
                      activeScopedAssignment.projectName ||
                      activeProject?.name ||
                      activeScopedAssignment.organizationName ||
                      activeOrganization?.name ||
                      'selected scope'
                    }: ${roleMeta.description}`
                  : roleMeta.description
              }
            >
              {roleMeta.shortLabel}
              {activeScopedAssignment ? ' · Scoped' : ''}
            </span>

            {permissions.canBackupDatabase && (
              <>
                <span className="h-3.5 w-px bg-blue-900/20" />
                <button
                  type="button"
                  onClick={handleBackupData}
                  disabled={backingUp}
                  className="px-2.5 py-1 bg-white/75 hover:bg-white disabled:opacity-60 text-slate-900 border border-[#7894F2] text-xs leading-4 font-semibold rounded transition flex items-center gap-1 whitespace-nowrap"
                  title="Download full Cloud Database dataset backup (all forms, projects & temporary forms)"
                >
                  <FolderDown className="w-3.5 h-3.5" />
                  <span>{backingUp ? 'Backing up...' : 'Backup Data'}</span>
                </button>
              </>
            )}

            {!effectiveIsViewOnly &&
              allFormTabIds.includes(activeTab) &&
              activeTab !== 'inventoryReports' && (
                <>
                  <span className="h-3.5 w-px bg-blue-900/20" />
                  <button
                    type="button"
                    onClick={toggleEntryForm}
                    className={`px-2.5 py-1 rounded text-xs leading-4 font-semibold transition flex items-center gap-1 whitespace-nowrap border ${
                      hideEntryForm
                        ? 'bg-blue-600 border-blue-700 text-white hover:bg-blue-700'
                        : 'bg-white/75 border-[#7894F2] text-slate-900 hover:bg-white'
                    }`}
                    title={
                      hideEntryForm
                        ? 'Show the data entry form'
                        : 'Hide the data entry form to view records in full width'
                    }
                  >
                    {hideEntryForm ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                    <span>{hideEntryForm ? 'Show Form' : 'Hide Form'}</span>
                  </button>

                  {activeTab !== 'tempForms' && activeTab !== 'locationDirectory' && (
                    <button
                      type="button"
                      onClick={toggleFormSummaryTable}
                      className={`px-2.5 py-1 rounded text-xs leading-4 font-semibold transition flex items-center gap-1 whitespace-nowrap border ${
                        hideFormSummaryTable
                          ? 'bg-blue-600 border-blue-700 text-white hover:bg-blue-700'
                          : 'bg-white/75 border-[#7894F2] text-slate-900 hover:bg-white'
                      }`}
                      title={
                        hideFormSummaryTable
                          ? 'Show saved records summary table for this entry form'
                          : 'Hide saved records summary table for distraction-free data entry'
                      }
                    >
                      {hideFormSummaryTable ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                      <span>{hideFormSummaryTable ? 'Show Table' : 'Hide Table'}</span>
                    </button>
                  )}
                </>
              )}

            <span className="h-3.5 w-px bg-blue-900/20" />
            <button
              type="button"
              onClick={() => setRightSidebarOpen((prev) => !prev)}
              className={`px-2.5 py-1 rounded text-xs leading-4 font-semibold transition flex items-center gap-1 whitespace-nowrap border ${
                rightSidebarOpen
                  ? 'bg-blue-600 border-blue-700 text-white hover:bg-blue-700'
                  : 'bg-white/75 border-[#7894F2] text-slate-900 hover:bg-white'
              }`}
              title={rightSidebarOpen ? 'Hide Farms & Analytics Sidebar' : 'Show Farms & Analytics Sidebar'}
            >
              {rightSidebarOpen ? (
                <PanelRightClose className="w-3.5 h-3.5" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" />
              )}
              <span>Analytics</span>
            </button>
          </div>
        </header>

        {/* Workspace Split: Main Content + Right Farms & Calculations Sidebar */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 lg:p-8 bg-slate-50 min-w-0">
            <div data-ui-form={activeFormKeyForUi} className="max-w-6xl mx-auto pb-12">
            {isAppOwner &&
              (uiConfig.formVisibilityConfig[activeFormKeyForUi]?.hidden ||
                uiConfig.formVisibilityConfig[activeFormKeyForUi]?.disabled) && (
                <div className="mb-4 px-4 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    <strong>Owner Preview Notice:</strong> This module is currently{' '}
                    {[
                      uiConfig.formVisibilityConfig[activeFormKeyForUi]?.hidden ? 'Hidden' : '',
                      uiConfig.formVisibilityConfig[activeFormKeyForUi]?.disabled
                        ? 'Disabled (Read-Only)'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' & ')}{' '}
                    for regular users via Owner UI Controls. Platform Owner retains full access.
                  </span>
                </div>
              )}
            {ownerDisabledState.disabled && (
              <div className="mb-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  <strong>Form Locked / Read-Only:</strong> {ownerDisabledState.message}
                </span>
              </div>
            )}
            {isViewOnly && (
              <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
                <Eye className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>View-Only Access:</strong> Your account is configured in read-only mode. You can view and explore authorized records, while adding, editing, or deleting entries is disabled.
                </span>
              </div>
            )}
            {!isViewOnly && isCurrentFormViewOnly && !ownerDisabledState.disabled && (
              <div className="mb-4 px-4 py-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center gap-2.5">
                <Eye className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  <strong>View-Only Form (Level 2.1 Assignment):</strong> Your Project Manager has assigned <strong>Form View</strong> access for this form. You can browse all records here, while filling or editing is disabled.
                </span>
              </div>
            )}
            {localScan && localScan.totalRecords > 0 && !isViewOnly && (
              <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <UploadCloud className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {localScan.totalRecords} unsynced local browser{' '}
                      {localScan.totalRecords === 1 ? 'entry' : 'entries'} found
                    </p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Detected in:{' '}
                      {localScan.moduleSummary
                        .map((m) => `${m.label} (${m.count})`)
                        .join(', ')}
                      . Sync once to migrate them into Cloud Database so nothing is lost.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleSyncLocalStorage}
                    disabled={syncingLocal}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold transition flex items-center gap-1.5"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{syncingLocal ? 'Syncing...' : 'Sync to Cloud'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissLocalSync}
                    disabled={syncingLocal}
                    className="px-2.5 py-1.5 rounded-lg border border-amber-300 hover:bg-amber-100 text-amber-800 font-medium transition"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {savingRecord && (
              <div className="mb-4 px-3.5 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-700 font-medium flex items-center gap-2">
                <div className="w-3.5 h-3.5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                <span>Syncing changes with Cloud Database...</span>
              </div>
            )}

            {(() => {
              const tabToModule: Partial<Record<ActiveTab, ModuleKey>> = {
                directory: 'beneficiaries',
                landRecords: 'landRecords',
                cra: 'activities',
                trainings: 'trainings',
                nutrition: 'nutritionLogs',
                convergence: 'convergences',
                sprinkler: 'sprinklers',
                cropDemo: 'cropDemoRecords',
                waterBudget: 'waterBudgets',
                netPlan: 'netPlans',
                rainfall: 'rainfallLogs',
                dugwell: 'dugwellLogs',
                waterStorageStructure: 'waterStorageStructures',
                swcWork: 'swcWorks',
                cropCutting: 'cropCuttingLogs',
                kharifCropSurvey: 'kharifCropSurveys',
                rabiCropSurvey: 'rabiCropSurveys',
                zaidCropSurvey: 'zaidCropSurveys',
                financeGrants: 'financeGrants',
                financeMasters: 'financeMasters',
                financeBudgets: 'financeBudgets',
                financeExpenses: 'financeExpenses',
                financeBeneficiaryAccounts: 'financeBeneficiaryAccounts',
                financeVendorAccounts: 'financeVendorAccounts',
                financeCostCentres: 'costCategories',
                financeWorkOrders: 'financeWorkOrders',
                financePurchaseOrders: 'financePurchaseOrders',
                inventoryGodowns: 'inventoryGodowns',
                inventoryCatalog: 'inventoryItems',
                inventoryTransfers: 'inventoryTransfers',
                inventoryAllocations: 'inventoryAllocations',
                inventoryReports: 'inventoryStockEntries',
              };
              const activeModule = tabToModule[activeTab];
              const scopedError =
                dataError ||
                (activeModule && activeTab !== 'netPlan' ? moduleErrors[activeModule] : null);
              if (
                !scopedError ||
                dataLoading ||
                activeTab === 'ownerPanel' ||
                activeTab === 'myDashboard' ||
                activeTab === 'security' ||
                activeTab === 'userDirectory' ||
                activeTab === 'projects' ||
                activeTab === 'tempForms' ||
                activeTab === 'locationDirectory'
              ) {
                return null;
              }
              return (
                <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{scopedError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={loadMasterData}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold shrink-0 transition"
                  >
                    Retry
                  </button>
                </div>
              );
            })()}

            {dataLoading &&
              activeTab !== 'ownerPanel' &&
              activeTab !== 'myDashboard' &&
              activeTab !== 'security' &&
              activeTab !== 'userDirectory' &&
              activeTab !== 'projects' &&
              activeTab !== 'tempForms' &&
              activeTab !== 'locationDirectory' && (
                <div className="mb-4 text-xs text-slate-500 flex items-center gap-2">
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                  <span>Loading authorized records from Cloud Database...</span>
                </div>
              )}

            {activeTab === 'ownerPanel' && isAppOwner && (
              <OwnerPanel
                currentUserEmail={profile.email}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
              />
            )}

            {activeTab === 'myDashboard' && (
              <MyDashboard
                onOpenFormTab={handleOpenFormTab}
                roleLabel={`${roleMeta.shortLabel} · ${villageScopeLabel}`}
              />
            )}

            {(activeTab === 'dashboard' || activeTab === 'allRecords') && (
              <CoreSystemsFilterAndToggleBar
                activeView={activeTab}
                onChangeView={(view) => setActiveTab(view)}
                filters={geoFilters}
                filterOptions={filterOptions}
                analytics={analytics}
                onChangeFilters={handleChangeGeoFilters}
                onResetFilters={handleResetGeoFilters}
              />
            )}

            {activeTab === 'dashboard' && (
              <DashboardOverview
                analytics={analytics}
                filters={geoFilters}
                onResetFilters={handleResetGeoFilters}
                onOpenFormTab={handleOpenFormTab}
                onViewFormTable={handleViewFormTable}
                onLoadSeedData={handleLoadSeedData}
                canSeedOrReset={permissions.canSeedOrReset}
                roleLabel={`${roleMeta.shortLabel} · ${villageScopeLabel}`}
                hideFilterStrip
                filteredVillages={filterOptions.villages}
              />
            )}

            {activeTab === 'allRecords' && (
              <AllFormsTableView
                selectedForm={selectedTableForm}
                onChangeSelectedForm={setSelectedTableForm}
                analytics={analytics}
                filters={geoFilters}
                onResetFilters={handleResetGeoFilters}
                onOpenFormTab={handleOpenFormTab}
                onEditRecord={handleOpenAndEditRecord}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                profile={profile}
                hideScopeResetBanner
              />
            )}

            {activeTab === 'projects' && permissions.canManageProjects && (
              <ProjectManagement
                initialOrgId={linkedProjectFocus.orgId}
                initialProjectId={linkedProjectFocus.projectId}
              />
            )}

            {activeTab === 'tempForms' && (
              <TempFormBuilder
                initialFormId={selectedTempFormId}
                initialMode={tempFormInitialMode}
                navigationKey={tempFormNavKey}
                selectedHeaderProjectId={selectedHeaderProjectId}
                onFormsChanged={loadSidebarTempForms}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'userDirectory' && permissions.canViewUsers && (
              <SecurityAccessPanel
                mode="directory"
                initialOrgFilter={linkedSecurityFilter.orgId}
                initialProjectFilter={linkedSecurityFilter.projectId}
              />
            )}

            {activeTab === 'security' && permissions.canViewUsers && (
              <SecurityAccessPanel
                mode="security"
                initialOrgFilter={linkedSecurityFilter.orgId}
                initialProjectFilter={linkedSecurityFilter.projectId}
                onNavigateToProjects={
                  permissions.canManageProjects ? handleNavigateToProjects : undefined
                }
                onNavigateToUserDirectory={handleNavigateToUserDirectory}
              />
            )}

            {activeTab === 'locationDirectory' && (
              <LocationDirectory
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={false}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'directory' && (
              <BeneficiaryMaster
                beneficiaries={orgScopedBeneficiaries}
                allBeneficiaries={beneficiaries}
                onAdd={(b) =>
                  handleCreateRecord('beneficiaries', b, setBeneficiaries, {
                    throwOnError: true,
                  })
                }
                onAddFamilyBatch={handleCreateBeneficiaryFamilyBatch}
                onUpdate={(updated) =>
                  handleUpdateRecord('beneficiaries', updated, setBeneficiaries, {
                    throwOnError: true,
                  })
                }
                onDelete={(id) => handleDeleteRecord('beneficiaries', id, setBeneficiaries)}
                onExportCSV={() =>
                  handleExportCSV(
                    orgScopedBeneficiaries.map((b) => ({
                      'Family Unique ID': resolveBeneficiaryFamilyUniqueId(b),
                      'Member / Beneficiary Unique ID': b.uniqueId || '',
                      'Relation with Head': b.relationWithHead || '',
                      'Is Head of Family': b.isHeadOfFamily || b.headOfHH === 'Yes' ? 'Yes' : 'No',
                      'Is Primary Farmer / Beneficiary':
                        b.isPrimaryBeneficiary === false ? 'No' : 'Yes',
                      'Beneficiary Name': b.name || '',
                      'Father / Husband Name': b.fatherHusbandName || '',
                      Gender: b.gender || '',
                      DOB: b.dob || '',
                      Age: b.age || '',
                      Education: b.education || '',
                      Occupation: b.occupation || '',
                      Category: b.category || '',
                      'Head of HH': b.headOfHH || (b.isHeadOfFamily ? 'Yes' : 'No'),
                      'Samagra ID': b.samagraId || '',
                      'Aadhaar Number': b.aadhaarNo || '',
                      'Mobile Number': b.mobileNo || '',
                      'Hamlet / Tola': b.hamletTola || '',
                      'PIN Code': b.pinCode || '',
                      Village: b.village || b.villageName || '',
                      'Gram Panchayat': b.gramPanchayat || '',
                      Cluster: b.cluster || b.clusterName || '',
                      Block: b.blockName || '',
                      Tehsil: b.tehsilName || '',
                      District: b.districtName || '',
                      State: b.stateName || '',
                      Project: b.projectName || '',
                      Organization: b.organizationName || '',
                      'Entry Date': b.entryDate || '',
                    })),
                    'Beneficiary_Master_Directory'
                  )
                }
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'directory' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'landRecords' && (
              <LandRecordsForm
                landRecords={orgScopedLandRecords}
                beneficiaries={orgScopedBeneficiaries}
                onAdd={async (l) => {
                  await handleCreateRecord('landRecords', l, setLandRecords, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('landRecords', updated, setLandRecords, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) => handleDeleteRecord('landRecords', id, setLandRecords)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'landRecords' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'cra' && (
              <CRAActivities
                activities={orgScopedActivities}
                beneficiaries={orgScopedBeneficiaries}
                landRecords={orgScopedLandRecords}
                onAdd={async (a) => {
                  await handleCreateRecord('activities', a, setActivities, { throwOnError: true });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('activities', updated, setActivities, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) => handleDeleteRecord('activities', id, setActivities)}
                onExportCSV={(rows, filename) =>
                  handleExportCSV(
                    Array.isArray(rows) && rows.length > 0
                      ? rows
                      : orgScopedActivities.map((a) => ({
                          'Entry Date': a.entryDate || '',
                          Year: a.year || '',
                          Season: a.season || '',
                          Cluster: a.cluster || '',
                          Village: a.village || '',
                          'Unique ID': a.uniqueId || '',
                          'Farmer Name': a.nameOfFarmer || '',
                          'Father / Husband Name': a.fatherHusbandName || '',
                          Gender: a.gender || '',
                          'Beneficiary Type': a.beneficiaryType || '',
                          Theme: a.theme || '',
                          'Activity Name': a.activityName || '',
                          'Unit 1': a.unit1Name || '',
                          'Unit 1 Value': a.unit1Value ?? '',
                          'Unit 2': a.unit2Name || '',
                          'Unit 2 Value': a.unit2Value ?? '',
                          'Unit 3': a.unit3Name || '',
                          'Unit 3 Value': a.unit3Value ?? '',
                          'Cost Category': a.costCategoryName || '',
                          'Cost Centre': a.costCentreName || '',
                          Remark: a.remark || '',
                        })),
                    filename || 'Climate_Resilient_Agriculture_CRA'
                  )
                }
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'cra' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
                customForms={activeScopedTempForms}
                allowedThemes={
                  profile.role === 'team_member' &&
                  Array.isArray(profile.assignedThemes) &&
                  profile.assignedThemes.length > 0
                    ? profile.assignedThemes
                    : undefined
                }
                onNavigateToForm={(tabId) => handleOpenFormTab(tabId as ActiveTab)}
                onOpenTempForm={(formId) => selectTempFormFromFlyout('fill', formId)}
                requestedThemeSelection={craRequestedSelection}
                onActiveSelectionChange={setActiveCraSelection}
                allowedFormKeys={allowedCraFormKeys}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
              />
            )}

            {activeTab === 'trainings' && (
              <TrainingsMeetings
                trainings={orgScopedTrainings}
                beneficiaries={orgScopedBeneficiaries}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={(t) => handleCreateRecord('trainings', t, setTrainings)}
                onUpdate={(updated) => handleUpdateRecord('trainings', updated, setTrainings)}
                onDelete={(id) => handleDeleteRecord('trainings', id, setTrainings)}
                onExportCSV={(customRows) =>
                  handleExportCSV(
                    Array.isArray(customRows) && customRows.length > 0
                      ? customRows
                      : orgScopedTrainings,
                    'Trainings_Meetings_Form2'
                  )
                }
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'trainings' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'nutrition' && (
              <HealthNutrition
                nutritionLogs={orgScopedNutritionLogs}
                beneficiaries={orgScopedBeneficiaries}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={(n) => handleCreateRecord('nutritionLogs', n, setNutritionLogs)}
                onUpdate={(updated) =>
                  handleUpdateRecord('nutritionLogs', updated, setNutritionLogs)
                }
                onDelete={(id) => handleDeleteRecord('nutritionLogs', id, setNutritionLogs)}
                onExportCSV={() =>
                  handleExportCSV(
                    orgScopedNutritionLogs.map((n) => ({
                      'Entry Date': n.entryDate || '',
                      Year: n.year || '',
                      Season: n.season || '',
                      District: n.districtName || '',
                      Block: n.blockName || '',
                      Cluster: n.cluster || '',
                      'Gram Panchayat': n.gramPanchayat || '',
                      Village: n.village || '',
                      'Unique ID': n.uniqueId || '',
                      'Farmer Name': n.nameOfFarmer || '',
                      'Father / Husband Name': n.fatherHusbandName || '',
                      Gender: n.gender || '',
                      'Beneficiary Type': n.beneficiaryType || '',
                      Theme: n.theme || '',
                      'Activity Name': n.activityName || '',
                      'Area (Ha)': n.areaHa ?? '',
                      'Cost Category': n.costCategoryName || '',
                      'Cost Centre': n.costCentreName || '',
                      Remark: n.remark || '',
                    })),
                    'Health_Nutrition_Form3'
                  )
                }
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'nutrition' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'convergence' && (
              <Convergence
                convergences={orgScopedConvergences}
                beneficiaries={orgScopedBeneficiaries}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={(c) => handleCreateRecord('convergences', c, setConvergences)}
                onUpdate={(updated) => handleUpdateRecord('convergences', updated, setConvergences)}
                onDelete={(id) => handleDeleteRecord('convergences', id, setConvergences)}
                onExportCSV={() =>
                  handleExportCSV(
                    orgScopedConvergences.map((c) => ({
                      'Plan Submitted Date': c.planSubmittedDate || '',
                      'Sanction Date': c.sanctionDate || '',
                      'Completion Year': c.completionYear || '',
                      District: c.districtName || '',
                      Block: c.blockName || '',
                      Cluster: c.cluster || '',
                      Village: c.village || '',
                      'Samagra ID': c.samagraId || '',
                      'Beneficiary Name': c.nameOfBeneficiary || '',
                      'Father / Husband Name': c.fatherHusbandName || '',
                      Gender: c.gender || '',
                      'Beneficiary Type': c.beneficiaryType || '',
                      Theme: c.theme || '',
                      'Khasra No': c.khasraNo || '',
                      Department: c.nameOfDepartment || '',
                      Scheme: c.scheme || '',
                      'Activity / Work': c.activityName || '',
                      'Area Planned (Ha)': c.areaPlannedHa ?? '',
                      'Area Covered (Ha)': c.areaCoveredHa ?? '',
                      'Estimated Amount (Rs)': c.estimatedAmount ?? '',
                      'Actual Expenses (Rs)': c.actualExpenses ?? '',
                      'Work Status': c.workStatus || '',
                      'TS / AS No': c.tsAs || '',
                      'Cost Category': c.costCategoryName || '',
                      'Cost Centre': c.costCentreName || '',
                    })),
                    'Convergences_Form4'
                  )
                }
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'convergence' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'sprinkler' && (
              <SprinklerActivities
                sprinklers={orgScopedSprinklers}
                beneficiaries={orgScopedBeneficiaries}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={(s) => handleCreateRecord('sprinklers', s, setSprinklers)}
                onUpdate={(updated) => handleUpdateRecord('sprinklers', updated, setSprinklers)}
                onDelete={(id) => handleDeleteRecord('sprinklers', id, setSprinklers)}
                onExportCSV={() =>
                  handleExportCSV(
                    orgScopedSprinklers.map((s) => ({
                      'Entry Date': s.entryDate || '',
                      Year: s.year || '',
                      District: s.districtName || '',
                      Block: s.blockName || '',
                      Cluster: s.cluster || '',
                      'Gram Panchayat': s.gramPanchayat || '',
                      Village: s.village || '',
                      'Unique ID': s.uniqueId || '',
                      'Farmer Name': s.nameOfFarmer || '',
                      'Father / Husband Name': s.fatherHusbandName || '',
                      Gender: s.gender || '',
                      'Beneficiary Type': s.beneficiaryType || '',
                      Theme: s.theme || '',
                      Activity: s.activity || '',
                      'Khasra No': s.khasraNo || '',
                      'Receipt No': s.receiptNo || '',
                      'Area Covered (Ha)': s.areaCoveredHac ?? '',
                      'Contribution Amount (Rs)': s.contributionAmount ?? '',
                      'Mobile No': s.mobileNo || '',
                      'Cost Category': s.costCategoryName || '',
                      'Cost Centre': s.costCentreName || '',
                      'Related Documents': s.relatedDocuments || '',
                    })),
                    'Sprinkler_Interventions_Form5'
                  )
                }
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'sprinkler' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'cropDemo' && (
              <CropDemoRegister
                records={orgScopedCropDemoRecords}
                beneficiaries={orgScopedBeneficiaries}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={(r) => handleCreateRecord('cropDemoRecords', r, setCropDemoRecords)}
                onUpdate={(updated) =>
                  handleUpdateRecord('cropDemoRecords', updated, setCropDemoRecords)
                }
                onDelete={(id) => handleDeleteRecord('cropDemoRecords', id, setCropDemoRecords)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'cropDemo' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'waterBudget' && (
              <WaterBudgetForm
                waterBudgets={orgScopedWaterBudgets}
                onAdd={(w) => handleCreateRecord('waterBudgets', w, setWaterBudgets)}
                onUpdate={(updated) => handleUpdateRecord('waterBudgets', updated, setWaterBudgets)}
                onDelete={(id) => handleDeleteRecord('waterBudgets', id, setWaterBudgets)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'waterBudget' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'netPlan' && (
              <NetPlanForm
                netPlans={orgScopedNetPlans}
                beneficiaries={orgScopedBeneficiaries}
                landRecords={orgScopedLandRecords}
                permissionError={moduleErrors.netPlans || null}
                onRetrySync={loadMasterData}
                onAdd={(n) => handleCreateRecord('netPlans', n, setNetPlans)}
                onUpdate={(updated) => handleUpdateRecord('netPlans', updated, setNetPlans)}
                onDelete={(id) => handleDeleteRecord('netPlans', id, setNetPlans)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'netPlan' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'rainfall' && (
              <RainfallLogForm
                rainfallLogs={orgScopedRainfallLogs}
                onAdd={(r) => handleCreateRecord('rainfallLogs', r, setRainfallLogs)}
                onUpdate={(updated) =>
                  handleUpdateRecord('rainfallLogs', updated, setRainfallLogs)
                }
                onDelete={(id) => handleDeleteRecord('rainfallLogs', id, setRainfallLogs)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'rainfall' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'dugwell' && (
              <DugwellMonitoringForm
                dugwellLogs={orgScopedDugwellLogs}
                onAdd={async (d) => {
                  await handleCreateRecord('dugwellLogs', d, setDugwellLogs, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('dugwellLogs', updated, setDugwellLogs, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) => handleDeleteRecord('dugwellLogs', id, setDugwellLogs)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'dugwell' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
                onOpenLocationDirectory={() => {
                  setActiveTab('locationDirectory');
                }}
              />
            )}

            {activeTab === 'waterStorageStructure' && (
              <WaterStorageStructureForm
                waterStorageStructures={orgScopedWaterStorageStructures}
                beneficiaries={orgScopedBeneficiaries}
                landRecords={orgScopedLandRecords}
                onAdd={async (w) => {
                  await handleCreateRecord('waterStorageStructures', w, setWaterStorageStructures, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('waterStorageStructures', updated, setWaterStorageStructures, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) => handleDeleteRecord('waterStorageStructures', id, setWaterStorageStructures)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={
                  pendingEdit?.tab === 'waterStorageStructure' ? pendingEdit.record : null
                }
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'swcWork' && (
              <SwcWorkForm
                swcWorks={orgScopedSwcWorks}
                beneficiaries={orgScopedBeneficiaries}
                landRecords={orgScopedLandRecords}
                onAdd={async (s) => {
                  await handleCreateRecord('swcWorks', s, setSwcWorks, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('swcWorks', updated, setSwcWorks, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) => handleDeleteRecord('swcWorks', id, setSwcWorks)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={
                  pendingEdit?.tab === 'swcWork' ? pendingEdit.record : null
                }
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'cropCutting' && (
              <CropCuttingForm
                cropCuttingLogs={orgScopedCropCuttingLogs}
                beneficiaries={orgScopedBeneficiaries}
                onAdd={async (c) => {
                  await handleCreateRecord('cropCuttingLogs', c, setCropCuttingLogs, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('cropCuttingLogs', updated, setCropCuttingLogs, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) => handleDeleteRecord('cropCuttingLogs', id, setCropCuttingLogs)}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={pendingEdit?.tab === 'cropCutting' ? pendingEdit.record : null}
                onClearExternalEdit={() => setPendingEdit(null)}
                onOpenLocationDirectory={() => {
                  setActiveTab('locationDirectory');
                }}
              />
            )}

            {activeTab === 'kharifCropSurvey' && (
              <KharifCropSurveyForm
                kharifCropSurveys={orgScopedKharifCropSurveys}
                beneficiaries={orgScopedBeneficiaries}
                landRecords={orgScopedLandRecords}
                onAdd={async (rec) => {
                  await handleCreateRecord('kharifCropSurveys', rec, setKharifCropSurveys, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('kharifCropSurveys', updated, setKharifCropSurveys, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) =>
                  handleDeleteRecord('kharifCropSurveys', id, setKharifCropSurveys)
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={
                  pendingEdit?.tab === 'kharifCropSurvey' ? pendingEdit.record : null
                }
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'rabiCropSurvey' && (
              <RabiCropSurveyForm
                rabiCropSurveys={orgScopedRabiCropSurveys}
                beneficiaries={orgScopedBeneficiaries}
                landRecords={orgScopedLandRecords}
                onAdd={async (rec) => {
                  await handleCreateRecord('rabiCropSurveys', rec, setRabiCropSurveys, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('rabiCropSurveys', updated, setRabiCropSurveys, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) =>
                  handleDeleteRecord('rabiCropSurveys', id, setRabiCropSurveys)
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={
                  pendingEdit?.tab === 'rabiCropSurvey' ? pendingEdit.record : null
                }
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'zaidCropSurvey' && (
              <ZaidCropSurveyForm
                zaidCropSurveys={orgScopedZaidCropSurveys}
                beneficiaries={orgScopedBeneficiaries}
                landRecords={orgScopedLandRecords}
                onAdd={async (rec) => {
                  await handleCreateRecord('zaidCropSurveys', rec, setZaidCropSurveys, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('zaidCropSurveys', updated, setZaidCropSurveys, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) =>
                  handleDeleteRecord('zaidCropSurveys', id, setZaidCropSurveys)
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
                externalEditRecord={
                  pendingEdit?.tab === 'zaidCropSurvey' ? pendingEdit.record : null
                }
                onClearExternalEdit={() => setPendingEdit(null)}
              />
            )}

            {activeTab === 'financeMasters' && (
              <FinanceHeadActivityMaster
                masters={orgScopedFinanceMasters}
                onAdd={async (m) => {
                  await handleCreateRecord('financeMasters', m, setFinanceMasters, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('financeMasters', updated, setFinanceMasters, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) =>
                  handleDeleteRecord('financeMasters', id, setFinanceMasters)
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'financeBeneficiaryAccounts' && (
              <FinanceBeneficiaryAccountForm
                records={orgScopedFinanceBeneficiaryAccounts}
                beneficiaries={orgScopedBeneficiaries}
                onAdd={async (acc) => {
                  await handleCreateRecord(
                    'financeBeneficiaryAccounts',
                    acc,
                    setFinanceBeneficiaryAccounts,
                    { throwOnError: true }
                  );
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord(
                    'financeBeneficiaryAccounts',
                    updated,
                    setFinanceBeneficiaryAccounts,
                    { throwOnError: true }
                  );
                }}
                onDelete={(id) =>
                  handleDeleteRecord(
                    'financeBeneficiaryAccounts',
                    id,
                    setFinanceBeneficiaryAccounts
                  )
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'financeVendorAccounts' && (
              <FinanceVendorAccountForm
                records={orgScopedFinanceVendorAccounts}
                onAdd={async (vendor) => {
                  await handleCreateRecord(
                    'financeVendorAccounts',
                    vendor,
                    setFinanceVendorAccounts,
                    { throwOnError: true }
                  );
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord(
                    'financeVendorAccounts',
                    updated,
                    setFinanceVendorAccounts,
                    { throwOnError: true }
                  );
                }}
                onDelete={(id) =>
                  handleDeleteRecord(
                    'financeVendorAccounts',
                    id,
                    setFinanceVendorAccounts
                  )
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'financeWorkOrders' && (
              <FinanceWorkOrderBook
                records={orgScopedFinanceWorkOrders}
                vendors={orgScopedFinanceVendorAccounts}
                godowns={orgScopedInventoryGodowns}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={async (wo) => {
                  await handleCreateRecord('financeWorkOrders', wo, setFinanceWorkOrders, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('financeWorkOrders', updated, setFinanceWorkOrders, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) =>
                  handleDeleteRecord('financeWorkOrders', id, setFinanceWorkOrders, {
                    throwOnError: true,
                  })
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'financePurchaseOrders' && (
              <FinancePurchaseOrderBook
                records={orgScopedFinancePurchaseOrders}
                vendors={orgScopedFinanceVendorAccounts}
                godowns={orgScopedInventoryGodowns}
                items={orgScopedInventoryItems}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={async (po) => {
                  await handleCreateRecord(
                    'financePurchaseOrders',
                    po,
                    setFinancePurchaseOrders,
                    { throwOnError: true }
                  );
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord(
                    'financePurchaseOrders',
                    updated,
                    setFinancePurchaseOrders,
                    { throwOnError: true }
                  );
                }}
                onDelete={(id) =>
                  handleDeleteRecord('financePurchaseOrders', id, setFinancePurchaseOrders, {
                    throwOnError: true,
                  })
                }
                onReceiveGrn={async (poId, payload) => {
                  if (!profile) {
                    throw new Error('You must be signed in to receive stock against a Purchase Order.');
                  }
                  if (
                    isViewOnlyProfile(profile) ||
                    !permissions?.canCreateRecords ||
                    !canEditForm(profile, 'financePurchaseOrders') ||
                    getFormDisabledState('financePurchaseOrders', isAppOwner).disabled
                  ) {
                    const poLock = getFormDisabledState('financePurchaseOrders', isAppOwner);
                    const msg = poLock.disabled
                      ? poLock.message
                      : 'Permission denied: Your account does not have edit permission on Purchase Order Book.';
                    showNotice('error', msg);
                    throw new Error(msg);
                  }
                  setSavingRecord(true);
                  try {
                    const res = await receivePurchaseOrderGrn(poId, payload);
                    if (res?.record) {
                      setFinancePurchaseOrders((prev) => {
                        const rest = prev.filter((row) => row.id !== res.record.id);
                        return [res.record, ...rest];
                      });
                    }
                    if (Array.isArray(res?.stockEntries) && res.stockEntries.length > 0) {
                      setInventoryStockEntries((prev) => {
                        const newIds = new Set(res.stockEntries.map((e) => e.id));
                        return [...res.stockEntries, ...prev.filter((row) => !newIds.has(row.id))];
                      });
                    }
                    void refreshSingleModule('inventoryItems', setInventoryItems);
                    void recordAuditLog({
                      actorUid: profile.uid,
                      actorEmail: profile.email,
                      actorRole: profile.role,
                      ownerAdminUid: tenantAdminUid,
                      projectId:
                        String(
                          res?.record?.projectId ||
                            (activeProjectId && activeProjectId !== 'ALL' ? activeProjectId : '') ||
                            ''
                        ) || null,
                      action: 'UPDATE',
                      resourceType: 'financePurchaseOrders',
                      resourceId: poId,
                      summary: `Received GRN (${payload.challanInvoiceNo || 'Auto'}) for PO ${
                        res?.record?.poNumber || poId
                      } into godown`,
                    });
                    showNotice(
                      'success',
                      `Stock inwarded to godown and Purchase Order ${
                        res?.record?.poNumber || ''
                      } updated (${res?.record?.poStatus || 'Received'}).`
                    );
                  } catch (err: unknown) {
                    const userMsg = formatApiUserMessage(
                      err,
                      'Failed to receive stock against Purchase Order.'
                    );
                    showNotice('error', userMsg);
                    throw new Error(userMsg);
                  } finally {
                    setSavingRecord(false);
                  }
                }}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'financeCostCentres' && (
              <CostCategoryCentreMaster
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAddCategory={async (c) => {
                  await handleCreateRecord('costCategories', c, setCostCategories, {
                    throwOnError: true,
                  });
                }}
                onUpdateCategory={async (updated) => {
                  await handleUpdateRecord('costCategories', updated, setCostCategories, {
                    throwOnError: true,
                  });
                }}
                onDeleteCategory={(id) =>
                  handleDeleteRecord('costCategories', id, setCostCategories)
                }
                onAddCentre={async (c) => {
                  await handleCreateRecord('costCentres', c, setCostCentres, {
                    throwOnError: true,
                  });
                }}
                onUpdateCentre={async (updated) => {
                  await handleUpdateRecord('costCentres', updated, setCostCentres, {
                    throwOnError: true,
                  });
                }}
                onDeleteCentre={(id) =>
                  handleDeleteRecord('costCentres', id, setCostCentres)
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {(activeTab === 'financeGrants' ||
              activeTab === 'financeBudgets' ||
              activeTab === 'financeExpenses') && (
              <FinanceManagementModule
                mode={
                  activeTab === 'financeGrants'
                    ? 'grants'
                    : activeTab === 'financeBudgets'
                      ? 'budgets'
                      : 'expenses'
                }
                grants={orgScopedFinanceGrants}
                budgets={orgScopedFinanceBudgets}
                expenses={orgScopedFinanceExpenses}
                masters={orgScopedFinanceMasters}
                beneficiaryAccounts={orgScopedFinanceBeneficiaryAccounts}
                vendorAccounts={orgScopedFinanceVendorAccounts}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAddGrant={async (g) => {
                  await handleCreateRecord('financeGrants', g, setFinanceGrants, {
                    throwOnError: true,
                  });
                }}
                onUpdateGrant={async (updated) => {
                  await handleUpdateRecord('financeGrants', updated, setFinanceGrants, {
                    throwOnError: true,
                  });
                }}
                onDeleteGrant={(id) =>
                  handleDeleteRecord('financeGrants', id, setFinanceGrants)
                }
                onAddBudget={async (b) => {
                  await handleCreateRecord('financeBudgets', b, setFinanceBudgets, {
                    throwOnError: true,
                  });
                }}
                onUpdateBudget={async (updated) => {
                  await handleUpdateRecord('financeBudgets', updated, setFinanceBudgets, {
                    throwOnError: true,
                  });
                }}
                onDeleteBudget={(id) =>
                  handleDeleteRecord('financeBudgets', id, setFinanceBudgets)
                }
                onAddExpense={async (e) => {
                  await handleCreateRecord('financeExpenses', e, setFinanceExpenses, {
                    throwOnError: true,
                  });
                }}
                onUpdateExpense={async (updated) => {
                  await handleUpdateRecord('financeExpenses', updated, setFinanceExpenses, {
                    throwOnError: true,
                  });
                }}
                onDeleteExpense={(id) =>
                  handleDeleteRecord('financeExpenses', id, setFinanceExpenses)
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'inventoryGodowns' && (
              <InventoryGodownMaster
                godowns={orgScopedInventoryGodowns}
                items={orgScopedInventoryItems}
                stockEntries={orgScopedInventoryStockEntries}
                transfers={orgScopedInventoryTransfers}
                allocations={orgScopedInventoryAllocations}
                onAdd={async (g) => {
                  await handleCreateRecord('inventoryGodowns', g, setInventoryGodowns, {
                    throwOnError: true,
                  });
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('inventoryGodowns', updated, setInventoryGodowns, {
                    throwOnError: true,
                  });
                }}
                onDelete={(id) =>
                  handleDeleteRecord('inventoryGodowns', id, setInventoryGodowns, {
                    throwOnError: true,
                  })
                }
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'inventoryCatalog' && (
              <InventoryItemStockInward
                items={orgScopedInventoryItems}
                stockEntries={orgScopedInventoryStockEntries}
                godowns={orgScopedInventoryGodowns}
                transfers={orgScopedInventoryTransfers}
                allocations={orgScopedInventoryAllocations}
                vendors={orgScopedFinanceVendorAccounts}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                workOrders={orgScopedFinanceWorkOrders}
                purchaseOrders={orgScopedFinancePurchaseOrders}
                onAddItem={async (it) => {
                  await handleCreateRecord('inventoryItems', it, setInventoryItems, {
                    throwOnError: true,
                  });
                }}
                onUpdateItem={async (updated) => {
                  await handleUpdateRecord('inventoryItems', updated, setInventoryItems, {
                    throwOnError: true,
                  });
                }}
                onDeleteItem={(id) =>
                  handleDeleteRecord('inventoryItems', id, setInventoryItems, {
                    throwOnError: true,
                  })
                }
                onAddStockEntry={async (entry) => {
                  await handleCreateRecord(
                    'inventoryStockEntries',
                    entry,
                    setInventoryStockEntries,
                    { throwOnError: true }
                  );
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onUpdateStockEntry={async (updated) => {
                  await handleUpdateRecord(
                    'inventoryStockEntries',
                    updated,
                    setInventoryStockEntries,
                    { throwOnError: true }
                  );
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onDeleteStockEntry={async (id) => {
                  await handleDeleteRecord(
                    'inventoryStockEntries',
                    id,
                    setInventoryStockEntries,
                    { throwOnError: true }
                  );
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'inventoryTransfers' && (
              <InventoryTransferShifting
                transfers={orgScopedInventoryTransfers}
                godowns={orgScopedInventoryGodowns}
                orgGodowns={orgOnlyInventoryGodowns}
                items={orgScopedInventoryItems}
                stockEntries={orgScopedInventoryStockEntries}
                allocations={orgScopedInventoryAllocations}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={async (tr) => {
                  await handleCreateRecord('inventoryTransfers', tr, setInventoryTransfers, {
                    throwOnError: true,
                  });
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord('inventoryTransfers', updated, setInventoryTransfers, {
                    throwOnError: true,
                  });
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onDelete={async (id) => {
                  await handleDeleteRecord('inventoryTransfers', id, setInventoryTransfers, {
                    throwOnError: true,
                  });
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'inventoryAllocations' && (
              <InventoryAllocationForm
                allocations={orgScopedInventoryAllocations}
                godowns={orgScopedInventoryGodowns}
                items={orgScopedInventoryItems}
                stockEntries={orgScopedInventoryStockEntries}
                transfers={orgScopedInventoryTransfers}
                beneficiaries={orgScopedBeneficiaries}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onAdd={async (al) => {
                  await handleCreateRecord('inventoryAllocations', al, setInventoryAllocations, {
                    throwOnError: true,
                  });
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onUpdate={async (updated) => {
                  await handleUpdateRecord(
                    'inventoryAllocations',
                    updated,
                    setInventoryAllocations,
                    { throwOnError: true }
                  );
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onDelete={async (id) => {
                  await handleDeleteRecord(
                    'inventoryAllocations',
                    id,
                    setInventoryAllocations,
                    { throwOnError: true }
                  );
                  void refreshSingleModule('inventoryItems', setInventoryItems);
                }}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
                hideSummaryTable={hideFormSummaryTable}
                hideEntryForm={effectiveHideEntryForm}
                onShowEntryForm={effectiveIsViewOnly ? undefined : showEntryForm}
              />
            )}

            {activeTab === 'inventoryReports' && (
              <InventoryLedgerReports
                godowns={orgScopedInventoryGodowns}
                orgGodowns={orgOnlyInventoryGodowns}
                items={orgScopedInventoryItems}
                stockEntries={orgScopedInventoryStockEntries}
                transfers={orgScopedInventoryTransfers}
                allocations={orgScopedInventoryAllocations}
                costCategories={orgScopedCostCategories}
                costCentres={orgScopedCostCentres}
                onExportCSV={(rows, filename) => handleExportCSV(rows, filename)}
              />
            )}
            </div>
          </div>

          {rightSidebarOpen && (
            <AnalyticsRightSidebar
              filters={geoFilters}
              filterOptions={filterOptions}
              analytics={analytics}
              onChangeFilters={handleChangeGeoFilters}
              onSelectFormTable={handleViewFormTable}
              onClose={() => setRightSidebarOpen(false)}
            />
          )}
        </div>
      </main>
      </div>

      {/* Create Own Admin Account Modal (for users currently working in Assigned Role) */}
      {ownAdminModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <UserPlus className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-bold">Create Your Own Admin Account</h3>
                  <p className="text-[11px] text-slate-300">
                    Full access with Admin role · Switch back to your assigned role anytime
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOwnAdminModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCreateOwnAdmin} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={ownAdminFullName}
                  onChange={(e) => setOwnAdminFullName(e.target.value)}
                  placeholder="Enter your full name"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile No. *
                </label>
                <input
                  type="tel"
                  value={ownAdminMobileNo}
                  onChange={(e) => setOwnAdminMobileNo(e.target.value)}
                  placeholder="Enter 10-digit mobile number"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  State *
                </label>
                <input
                  type="text"
                  value={ownAdminStateName}
                  onChange={(e) => setOwnAdminStateName(e.target.value)}
                  placeholder="Enter your state"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOwnAdminModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={switchingAccountMode}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm"
                >
                  {switchingAccountMode ? 'Creating...' : 'Create & Open Admin Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
