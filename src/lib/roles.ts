/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_FORM_CATEGORY_MAP,
  FORM_CATEGORIES,
  type FormCategoryId,
} from '../data/formCategories';
import {
  CROP_ROTATION_FORM_KEY,
  CROP_ROTATION_FORM_LABEL,
  MIXED_INTERCROPPING_FORM_KEY,
  MIXED_INTERCROPPING_FORM_LABEL,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
  SOIL_HEALTH_CARD_FORM_KEY,
  SOIL_HEALTH_CARD_FORM_LABEL,
} from '../data/dynamicFormConsole';

export const CRA_SUBFORM_KEYS = [
  `cra:${CROP_ROTATION_FORM_KEY}`,
  `cra:${SOIL_HEALTH_CARD_FORM_KEY}`,
  `cra:${MIXED_INTERCROPPING_FORM_KEY}`,
  `cra:${ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY}`,
] as const;

export function expandLegacyFormKeys(keys: string[]): string[] {
  const out: string[] = [];
  for (const raw of keys) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    if (clean === 'cra') {
      for (const subKey of CRA_SUBFORM_KEYS) {
        if (!out.includes(subKey)) out.push(subKey);
      }
    } else if (!out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

export type SecurityRole =
  | 'admin'
  | 'state_incharge'
  | 'project_manager'
  | 'team_member'
  | 'field_worker';

export type AccessMode = 'edit' | 'view_only';

export const SECURITY_ROLES: SecurityRole[] = [
  'admin',
  'state_incharge',
  'project_manager',
  'team_member',
  'field_worker',
];

export interface AssignableFormOption {
  key: string;
  label: string;
  shortLabel: string;
  categoryId: FormCategoryId | null;
}

export const ASSIGNABLE_FORMS: readonly AssignableFormOption[] = [
  { key: 'directory', label: 'Beneficiary Register (Master Directory)', shortLabel: 'Beneficiary Register', categoryId: 'master_governance' },
  { key: 'landRecords', label: 'Land Records Detail', shortLabel: 'Land Records Detail', categoryId: 'master_governance' },
  { key: 'locationDirectory', label: 'Location Directory', shortLabel: 'Location Directory', categoryId: 'master_governance' },
  { key: `cra:${CROP_ROTATION_FORM_KEY}`, label: CROP_ROTATION_FORM_LABEL, shortLabel: CROP_ROTATION_FORM_LABEL, categoryId: 'climate_resilient_agriculture' },
  { key: `cra:${SOIL_HEALTH_CARD_FORM_KEY}`, label: SOIL_HEALTH_CARD_FORM_LABEL, shortLabel: SOIL_HEALTH_CARD_FORM_LABEL, categoryId: 'climate_resilient_agriculture' },
  { key: `cra:${MIXED_INTERCROPPING_FORM_KEY}`, label: MIXED_INTERCROPPING_FORM_LABEL, shortLabel: MIXED_INTERCROPPING_FORM_LABEL, categoryId: 'climate_resilient_agriculture' },
  { key: `cra:${ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY}`, label: ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL, shortLabel: 'Organic Fertilizers & Formulations', categoryId: 'climate_resilient_agriculture' },
  { key: 'trainings', label: 'Form 2: Trainings & Meetings', shortLabel: 'Form 2: Trainings', categoryId: 'trainings_capacity_building' },
  { key: 'nutrition', label: 'Form 3: Health & Nutrition', shortLabel: 'Form 3: Nutrition', categoryId: 'healthcare_nutrition' },
  { key: 'convergence', label: 'Form 4: Convergence', shortLabel: 'Form 4: Convergence', categoryId: 'convergence_govt_schemes' },
  { key: 'sprinkler', label: 'Beneficiary Cash Contribution Register', shortLabel: 'Beneficiary Cash Contribution Register', categoryId: 'sustainable_agriculture' },
  { key: 'cropDemo', label: 'Form 8: Crop Demo Sheet', shortLabel: 'Form 8: Crop Demo', categoryId: 'sustainable_agriculture' },
  { key: 'waterBudget', label: 'Form 9: Water Budget', shortLabel: 'Form 9: Water Budget', categoryId: 'watershed_development' },
  { key: 'netPlan', label: 'Form 10: भूमि नियोजन पत्रिका (Net Plan)', shortLabel: 'Form 10: Net Plan', categoryId: 'watershed_development' },
  { key: 'rainfall', label: 'Form 11: Daily Rainfall Log', shortLabel: 'Form 11: Rainfall', categoryId: 'watershed_development' },
  { key: 'dugwell', label: 'Form 12: Dugwell Water Level', shortLabel: 'Form 12: Dugwell', categoryId: 'watershed_development' },
  { key: 'waterStorageStructure', label: 'Water Storage Structure (WHS) Details', shortLabel: 'Water Storage Structure (WHS)', categoryId: 'watershed_development' },
  { key: 'swcWork', label: 'Soil & Water Conservation (SWC) Works', shortLabel: 'SWC Works', categoryId: 'watershed_development' },
  { key: 'cropCutting', label: 'Form 13: Crop Cutting Data', shortLabel: 'Form 13: Crop Cutting', categoryId: 'sustainable_agriculture' },
  { key: 'financeGrants', label: 'Finance: Grants & Fund Receipts', shortLabel: 'Grants & Receipts', categoryId: 'finance_grants_management' },
  { key: 'financeMasters', label: 'Finance: Budget Head, Sub-Head & Activity Master', shortLabel: 'Head & Activity Master', categoryId: 'finance_grants_management' },
  { key: 'financeBudgets', label: 'Finance: Budget Master', shortLabel: 'Budget Master', categoryId: 'finance_grants_management' },
  { key: 'financeExpenses', label: 'Finance: Expense Entry', shortLabel: 'Expense Entry', categoryId: 'finance_grants_management' },
  { key: 'financeBeneficiaryAccounts', label: 'Finance: Beneficiary Account', shortLabel: 'Beneficiary Account', categoryId: 'finance_grants_management' },
  { key: 'financeVendorAccounts', label: 'Finance: Vendor Accounts', shortLabel: 'Vendor Accounts', categoryId: 'finance_grants_management' },
  { key: 'financeCostCentres', label: 'Finance: Cost Categories & Centres', shortLabel: 'Cost Categories & Centres', categoryId: 'finance_grants_management' },
  { key: 'financeWorkOrders', label: 'Finance: Work Order Book', shortLabel: 'Work Order Book', categoryId: 'finance_grants_management' },
  { key: 'financePurchaseOrders', label: 'Finance: Purchase Order Book', shortLabel: 'Purchase Order Book', categoryId: 'finance_grants_management' },
  { key: 'inventoryGodowns', label: 'Inventory: Godown & Store Master', shortLabel: 'Godown & Store Master', categoryId: 'inventory_stock_management' },
  { key: 'inventoryCatalog', label: 'Inventory: Item & Asset Catalog (Stock Inward)', shortLabel: 'Item & Stock Inward', categoryId: 'inventory_stock_management' },
  { key: 'inventoryTransfers', label: 'Inventory: Stock & Asset Transfer (Shifting)', shortLabel: 'Stock & Asset Transfer', categoryId: 'inventory_stock_management' },
  { key: 'inventoryAllocations', label: 'Inventory: Village & Beneficiary Allocation', shortLabel: 'Village & Beneficiary Allocation', categoryId: 'inventory_stock_management' },
  { key: 'inventoryReports', label: 'Inventory: Stock & Asset Ledger Reports', shortLabel: 'Stock & Asset Reports', categoryId: 'inventory_stock_management' },
  { key: 'kharifCropSurvey', label: 'Kharif Crop & Area Survey', shortLabel: 'Kharif Crop & Area Survey', categoryId: 'surveys' },
  { key: 'rabiCropSurvey', label: 'Rabi Crop & Area Survey', shortLabel: 'Rabi Crop & Area Survey', categoryId: 'surveys' },
  { key: 'zaidCropSurvey', label: 'Zaid Crop & Area Survey', shortLabel: 'Zaid Crop & Area Survey', categoryId: 'surveys' },
  { key: 'tempForms', label: 'Create Own Forms', shortLabel: 'Create Own Forms', categoryId: null },
] as const;

export const MODULE_TO_FORM_KEY: Record<string, string> = {
  beneficiaries: 'directory',
  landRecords: 'landRecords',
  activities: 'cra',
  trainings: 'trainings',
  nutritionLogs: 'nutrition',
  convergences: 'convergence',
  sprinklers: 'sprinkler',
  cropDemoRecords: 'cropDemo',
  waterBudgets: 'waterBudget',
  netPlans: 'netPlan',
  rainfallLogs: 'rainfall',
  dugwellLogs: 'dugwell',
  waterStorageStructures: 'waterStorageStructure',
  swcWorks: 'swcWork',
  cropCuttingLogs: 'cropCutting',
  financeGrants: 'financeGrants',
  financeMasters: 'financeMasters',
  financeBudgets: 'financeBudgets',
  financeExpenses: 'financeExpenses',
  financeBeneficiaryAccounts: 'financeBeneficiaryAccounts',
  financeVendorAccounts: 'financeVendorAccounts',
  costCategories: 'financeCostCentres',
  costCentres: 'financeCostCentres',
  financeWorkOrders: 'financeWorkOrders',
  financePurchaseOrders: 'financePurchaseOrders',
  inventoryGodowns: 'inventoryGodowns',
  inventoryItems: 'inventoryCatalog',
  inventoryStockEntries: 'inventoryCatalog',
  inventoryTransfers: 'inventoryTransfers',
  inventoryAllocations: 'inventoryAllocations',
  kharifCropSurveys: 'kharifCropSurvey',
  rabiCropSurveys: 'rabiCropSurvey',
  zaidCropSurveys: 'zaidCropSurvey',
};

export interface TeamWorkAssignmentRow {
  id: string;
  assignedThemes: string[];
  assignedForms: string[];
  formView: boolean;
  formEditOrFill: boolean;
  formHide: boolean;
}

export interface TeamWorkCapabilities {
  canCreateTempForms: boolean;
  canCreateFieldWorkers: boolean;
  canAssignVillagesToFieldWorkers: boolean;
}

export interface TeamWorkAssignmentPayload extends TeamWorkCapabilities {
  accessMode: AccessMode;
  assignedThemes: string[];
  assignedForms: string[];
  viewForms: string[];
  editForms: string[];
  hiddenForms: string[];
  workAssignmentRows: TeamWorkAssignmentRow[];
}

export interface ScopedRoleAssignment {
  id: string;
  organizationId: string;
  organizationName?: string;
  projectId: string;
  projectName?: string;
  role: SecurityRole;
  accessMode: AccessMode;
}

export interface RoleMetadata {
  role: SecurityRole;
  level: 1 | 1.5 | 2 | 3 | 4;
  levelLabel: '1' | '2.1' | '2' | '3' | '4';
  label: string;
  shortLabel: string;
  badgeColor: string;
  description: string;
  scopeSummary: string;
  permissions: RolePermissions;
}

export interface RolePermissions {
  canViewAllVillages: boolean;
  canCreateRecords: boolean;
  canEditAnyRecord: boolean;
  canEditOwnRecords: boolean;
  canDeleteRecords: boolean;
  canExportData: boolean;
  canBackupDatabase: boolean;
  canManageUsers: boolean;
  canManageFieldWorkers: boolean;
  canCreateFieldWorker: boolean;
  canAssignVillageToFieldWorker: boolean;
  canViewUsers: boolean;
  canViewAuditLogs: boolean;
  canViewProjectAuditAndTeam: boolean;
  canSeedOrReset: boolean;
  canManageOrganizations: boolean;
  canManageProjects: boolean;
  canDesignTempForms: boolean;
}

export const ROLE_HIERARCHY: Record<SecurityRole, RoleMetadata> = {
  admin: {
    role: 'admin',
    level: 4,
    levelLabel: '4',
    label: 'Admin',
    shortLabel: 'L4 · Admin',
    badgeColor: 'bg-rose-100 text-rose-800 border-rose-200',
    description:
      'Full system administrator with complete control to create multiple organizations, create and assign multiple projects to Project Managers, create team members with custom roles, forms, themes, and edit/view-only permissions, backups, and audit logs.',
    scopeSummary: 'All Organizations, Multi-Project Control & Security Admin',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: true,
      canExportData: true,
      canBackupDatabase: true,
      canManageUsers: true,
      canManageFieldWorkers: true,
      canCreateFieldWorker: true,
      canAssignVillageToFieldWorker: true,
      canViewUsers: true,
      canViewAuditLogs: true,
      canViewProjectAuditAndTeam: true,
      canSeedOrReset: true,
      canManageOrganizations: true,
      canManageProjects: true,
      canDesignTempForms: true,
    },
  },
  state_incharge: {
    role: 'state_incharge',
    level: 3,
    levelLabel: '3',
    label: 'State Incharge',
    shortLabel: 'L3 · State Incharge',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
    description:
      'State-level supervisory authority able to create team members, assign State Incharge / Project Manager / Team Member (L2.1) / Field Worker roles with form, theme, and edit or view-only access, manage state projects & locations, design/archive project temporary forms, export reports, download backups, and view audit logs.',
    scopeSummary: 'State-Wide Projects, Temporary Forms, Team Creation & Role Assignment',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: true,
      canExportData: true,
      canBackupDatabase: true,
      canManageUsers: true,
      canManageFieldWorkers: true,
      canCreateFieldWorker: true,
      canAssignVillageToFieldWorker: true,
      canViewUsers: true,
      canViewAuditLogs: true,
      canViewProjectAuditAndTeam: true,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageProjects: true,
      canDesignTempForms: true,
    },
  },
  project_manager: {
    role: 'project_manager',
    level: 2,
    levelLabel: '2',
    label: 'Project Manager',
    shortLabel: 'L2 · Project Manager',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
    description:
      'Project manager able to manage one or more assigned projects separately, create Team Members (Level 2.1) with granular theme/form view, edit, hide & delegated permissions, create Field Workers with multi-village scope, design project temporary forms, export CSV reports, and download database backups.',
    scopeSummary: 'Assigned Projects · Assign Team Members (L2.1), Field Workers & Backups',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: true,
      canExportData: true,
      canBackupDatabase: true,
      canManageUsers: false,
      canManageFieldWorkers: true,
      canCreateFieldWorker: true,
      canAssignVillageToFieldWorker: true,
      canViewUsers: true,
      canViewAuditLogs: false,
      canViewProjectAuditAndTeam: true,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageProjects: true,
      canDesignTempForms: true,
    },
  },
  team_member: {
    role: 'team_member',
    level: 1.5,
    levelLabel: '2.1',
    label: 'Team Member',
    shortLabel: 'L2.1 · Team Member',
    badgeColor: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    description:
      'Project-level Team Member (Level 2.1) operating under a Project Manager with checkbox-assigned themes, per-form View / Edit-or-Fill / Hide controls, and optional delegated rights to create temporary forms, create Field Workers, and assign villages to Field Workers.',
    scopeSummary: 'Granular Theme & Form Access · Optional Temp Forms & FW Delegation',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: false,
      canExportData: true,
      canBackupDatabase: false,
      canManageUsers: false,
      canManageFieldWorkers: false,
      canCreateFieldWorker: false,
      canAssignVillageToFieldWorker: false,
      canViewUsers: true,
      canViewAuditLogs: false,
      canViewProjectAuditAndTeam: true,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageProjects: false,
      canDesignTempForms: false,
    },
  },
  field_worker: {
    role: 'field_worker',
    level: 1,
    levelLabel: '1',
    label: 'Field Worker',
    shortLabel: 'L1 · Field Worker',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    description:
      'Ground-level enumerator who can view records across all villages of their assigned project(s) and create or edit forms only for their own assigned village(s), forms, and themes (unless set to View Only).',
    scopeSummary: 'View All Project Villages · Edit Own Assigned Village(s)',
    permissions: {
      canViewAllVillages: false,
      canCreateRecords: true,
      canEditAnyRecord: false,
      canEditOwnRecords: true,
      canDeleteRecords: false,
      canExportData: false,
      canBackupDatabase: false,
      canManageUsers: false,
      canManageFieldWorkers: false,
      canCreateFieldWorker: false,
      canAssignVillageToFieldWorker: false,
      canViewUsers: false,
      canViewAuditLogs: false,
      canViewProjectAuditAndTeam: false,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageProjects: false,
      canDesignTempForms: false,
    },
  },
};

export function isValidSecurityRole(value: unknown): value is SecurityRole {
  return (
    typeof value === 'string' &&
    SECURITY_ROLES.includes(value as SecurityRole)
  );
}

export function isValidAccessMode(value: unknown): value is AccessMode {
  return value === 'edit' || value === 'view_only';
}

export function getRoleMetadata(role: SecurityRole): RoleMetadata {
  return ROLE_HIERARCHY[role] || ROLE_HIERARCHY.field_worker;
}

/**
 * Returns forms belonging to the selected themes.
 * If no themes are selected, returns all assignable forms.
 */
export function getFormsForThemes(themeIds: string[]): AssignableFormOption[] {
  const normalized = themeIds.map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (normalized.length === 0) {
    return [...ASSIGNABLE_FORMS];
  }
  const knownThemeIds = new Set(FORM_CATEGORIES.map((c) => c.id.toLowerCase()));
  const selectedKnownThemes = normalized.filter((t) => knownThemeIds.has(t));
  const hasCustomThemes = normalized.some((t) => !knownThemeIds.has(t));

  // If only custom theme(s) are selected, expose all assignable forms so any form can be linked to the new theme
  if (selectedKnownThemes.length === 0 && hasCustomThemes) {
    return [...ASSIGNABLE_FORMS];
  }

  const themeSet = new Set(selectedKnownThemes);
  return ASSIGNABLE_FORMS.filter(
    (form) =>
      (form.categoryId !== null && themeSet.has(form.categoryId.toLowerCase())) ||
      (hasCustomThemes && form.categoryId === null)
  );
}

export function createEmptyWorkAssignmentRow(index = 0): TeamWorkAssignmentRow {
  return {
    id: `row_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    assignedThemes: [],
    assignedForms: [],
    formView: true,
    formEditOrFill: true,
    formHide: false,
  };
}

export function sanitizeWorkAssignmentRows(input: unknown): TeamWorkAssignmentRow[] {
  if (!Array.isArray(input)) return [];
  const validFormKeys = new Set(ASSIGNABLE_FORMS.map((f) => f.key));
  const out: TeamWorkAssignmentRow[] = [];

  for (let i = 0; i < input.length && out.length < 20; i++) {
    const raw = input[i];
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const seenThemes = new Set<string>();
    const themes: string[] = [];
    if (Array.isArray(row.assignedThemes)) {
      for (const rawTheme of row.assignedThemes) {
        if (typeof rawTheme !== 'string') continue;
        const clean = rawTheme.trim().slice(0, 120);
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seenThemes.has(key)) continue;
        seenThemes.add(key);
        themes.push(clean);
        if (themes.length >= 30) break;
      }
    }
    const forms = Array.isArray(row.assignedForms)
      ? Array.from(
          new Set(
            expandLegacyFormKeys(
              row.assignedForms
                .filter((f): f is string => typeof f === 'string')
                .map((f) => f.trim())
            ).filter((f) => validFormKeys.has(f))
          )
        ).slice(0, 30)
      : [];
    const formHide = Boolean(row.formHide);
    const formEditOrFill = formHide ? false : Boolean(row.formEditOrFill);
    const formView = formHide ? false : Boolean(row.formView || formEditOrFill);

    out.push({
      id:
        typeof row.id === 'string' && row.id.trim()
          ? row.id.trim().slice(0, 64)
          : `row_${i + 1}`,
      assignedThemes: themes,
      assignedForms: forms,
      formView,
      formEditOrFill,
      formHide,
    });
  }
  return out;
}

/**
 * Compiles the multi-row Team Member (Level 2.1) work assignment table + capability
 * checkboxes into flat Firestore-rule-enforceable arrays and booleans.
 */
export function compileWorkAssignmentPayload(
  rows: TeamWorkAssignmentRow[],
  capabilities: TeamWorkCapabilities
): TeamWorkAssignmentPayload {
  const cleanRows = sanitizeWorkAssignmentRows(rows);
  const viewSet = new Set<string>();
  const editSet = new Set<string>();
  const hideSet = new Set<string>();
  const themeSet = new Set<string>();

  for (const row of cleanRows) {
    const targetForms =
      row.assignedForms.length > 0
        ? row.assignedForms
        : row.assignedThemes.length > 0
          ? getFormsForThemes(row.assignedThemes).map((f) => f.key)
          : ASSIGNABLE_FORMS.map((f) => f.key);

    if (row.formHide) {
      for (const f of targetForms) {
        hideSet.add(f);
        viewSet.delete(f);
        editSet.delete(f);
      }
    } else {
      for (const t of row.assignedThemes) {
        themeSet.add(t);
      }
      if (row.formView || row.formEditOrFill) {
        for (const f of targetForms) {
          hideSet.delete(f);
          viewSet.add(f);
          if (row.formEditOrFill) {
            editSet.add(f);
          }
          const formDef = ASSIGNABLE_FORMS.find((opt) => opt.key === f);
          if (formDef?.categoryId) {
            themeSet.add(formDef.categoryId);
          }
        }
      }
    }
  }

  if (capabilities.canCreateTempForms && !hideSet.has('tempForms')) {
    viewSet.add('tempForms');
    editSet.add('tempForms');
  }

  const viewForms = Array.from(viewSet).slice(0, 30);
  const editForms = Array.from(editSet).slice(0, 30);
  const hiddenForms = Array.from(hideSet).slice(0, 30);
  const assignedForms = Array.from(new Set([...viewForms, ...editForms])).slice(0, 30);
  const assignedThemes = Array.from(themeSet).slice(0, 30);

  const hasAnyWriteCapability =
    editForms.length > 0 ||
    capabilities.canCreateTempForms ||
    capabilities.canCreateFieldWorkers ||
    capabilities.canAssignVillagesToFieldWorkers ||
    (viewForms.length === 0 && hiddenForms.length === 0);

  return {
    accessMode: hasAnyWriteCapability ? 'edit' : 'view_only',
    assignedThemes,
    assignedForms,
    viewForms,
    editForms,
    hiddenForms,
    canCreateTempForms: Boolean(capabilities.canCreateTempForms),
    canCreateFieldWorkers: Boolean(capabilities.canCreateFieldWorkers),
    canAssignVillagesToFieldWorkers: Boolean(capabilities.canAssignVillagesToFieldWorkers),
    workAssignmentRows: cleanRows,
  };
}

export function buildWorkAssignmentFromProfile(profile?: {
  accessMode?: AccessMode | null;
  assignedThemes?: string[] | null;
  assignedForms?: string[] | null;
  viewForms?: string[] | null;
  editForms?: string[] | null;
  hiddenForms?: string[] | null;
  canCreateTempForms?: boolean | null;
  canCreateFieldWorkers?: boolean | null;
  canAssignVillagesToFieldWorkers?: boolean | null;
  workAssignmentRows?: TeamWorkAssignmentRow[] | null;
} | null): {
  rows: TeamWorkAssignmentRow[];
  capabilities: TeamWorkCapabilities;
} {
  const capabilities: TeamWorkCapabilities = {
    canCreateTempForms: Boolean(profile?.canCreateTempForms),
    canCreateFieldWorkers: Boolean(profile?.canCreateFieldWorkers),
    canAssignVillagesToFieldWorkers: Boolean(profile?.canAssignVillagesToFieldWorkers),
  };

  if (profile?.workAssignmentRows && profile.workAssignmentRows.length > 0) {
    return {
      rows: sanitizeWorkAssignmentRows(profile.workAssignmentRows),
      capabilities,
    };
  }

  const rows: TeamWorkAssignmentRow[] = [];
  const editForms = Array.isArray(profile?.editForms)
    ? expandLegacyFormKeys(profile!.editForms.filter(Boolean))
    : [];
  const viewForms = Array.isArray(profile?.viewForms)
    ? expandLegacyFormKeys(profile!.viewForms.filter(Boolean))
    : [];
  const hiddenForms = Array.isArray(profile?.hiddenForms)
    ? expandLegacyFormKeys(profile!.hiddenForms.filter(Boolean))
    : [];
  const assignedThemes = Array.isArray(profile?.assignedThemes)
    ? profile!.assignedThemes.filter(Boolean)
    : [];
  const assignedForms = Array.isArray(profile?.assignedForms)
    ? expandLegacyFormKeys(profile!.assignedForms.filter(Boolean))
    : [];

  const deriveThemes = (formKeys: string[]): string[] => {
    const out = new Set<string>();
    for (const k of formKeys) {
      const def = ASSIGNABLE_FORMS.find((f) => f.key === k);
      if (def?.categoryId) out.add(def.categoryId);
    }
    return Array.from(out);
  };

  if (editForms.length > 0) {
    rows.push({
      id: 'row_edit',
      assignedThemes: deriveThemes(editForms),
      assignedForms: editForms,
      formView: true,
      formEditOrFill: true,
      formHide: false,
    });
  }

  const viewOnlyForms = viewForms.filter((f) => !editForms.includes(f));
  if (viewOnlyForms.length > 0) {
    rows.push({
      id: 'row_view',
      assignedThemes: deriveThemes(viewOnlyForms),
      assignedForms: viewOnlyForms,
      formView: true,
      formEditOrFill: false,
      formHide: false,
    });
  }

  if (hiddenForms.length > 0) {
    rows.push({
      id: 'row_hide',
      assignedThemes: deriveThemes(hiddenForms),
      assignedForms: hiddenForms,
      formView: false,
      formEditOrFill: false,
      formHide: true,
    });
  }

  if (rows.length === 0) {
    const isViewOnly = profile?.accessMode === 'view_only';
    rows.push({
      id: 'row_default',
      assignedThemes,
      assignedForms,
      formView: true,
      formEditOrFill: !isViewOnly,
      formHide: false,
    });
  }

  return { rows, capabilities };
}

/**
 * Returns the security roles an actor is authorized to create/assign.
 * - Admin: all 5 roles
 * - State Incharge: State Incharge, Project Manager, Team Member (L2.1), Field Worker
 * - Project Manager: Team Member (L2.1), Field Worker
 * - Team Member (L2.1): Field Worker (only if canCreateFieldWorkers is granted)
 */
export function getAssignableRoles(
  actorRole: SecurityRole,
  actorProfile?: {
    canCreateFieldWorkers?: boolean | null;
  } | null
): SecurityRole[] {
  if (actorRole === 'admin') {
    return ['admin', 'state_incharge', 'project_manager', 'team_member', 'field_worker'];
  }
  if (actorRole === 'state_incharge') {
    return ['state_incharge', 'project_manager', 'team_member', 'field_worker'];
  }
  if (actorRole === 'project_manager') {
    return ['team_member', 'field_worker'];
  }
  if (actorRole === 'team_member' && actorProfile?.canCreateFieldWorkers) {
    return ['field_worker'];
  }
  return [];
}

export function canManageTargetRole(
  actorRole: SecurityRole,
  targetRole: SecurityRole,
  actorProfile?: {
    canCreateFieldWorkers?: boolean | null;
    canAssignVillagesToFieldWorkers?: boolean | null;
  } | null
): boolean {
  if (getAssignableRoles(actorRole, actorProfile).includes(targetRole)) {
    return true;
  }
  if (
    actorRole === 'team_member' &&
    targetRole === 'field_worker' &&
    actorProfile?.canAssignVillagesToFieldWorkers
  ) {
    return true;
  }
  return false;
}

/**
 * Returns the subordinate team roles whose Portal Access and Data Entry Permission
 * can be activated or deactivated by the given actor role.
 * - admin: non-owner admin (portal only), state_incharge, project_manager, team_member, field_worker
 * - state_incharge: project_manager, team_member, field_worker
 * - project_manager: team_member, field_worker
 * - team_member: field_worker
 * - field_worker: none
 */
export function getSubordinateTeamRoles(actorRole: SecurityRole): SecurityRole[] {
  if (actorRole === 'admin') {
    return ['admin', 'state_incharge', 'project_manager', 'team_member', 'field_worker'];
  }
  if (actorRole === 'state_incharge') {
    return ['project_manager', 'team_member', 'field_worker'];
  }
  if (actorRole === 'project_manager') {
    return ['team_member', 'field_worker'];
  }
  if (actorRole === 'team_member') {
    return ['field_worker'];
  }
  return [];
}

export interface AccessControlUserLike {
  uid?: string | null;
  email?: string | null;
  role: SecurityRole;
  isActive?: boolean | null;
  isPlatformOwner?: boolean | null;
  organizationId?: string | null;
  assignedOrganizationIds?: string[] | null;
  assignedProjectIds?: string[] | null;
  scopedRoleAssignments?: ScopedRoleAssignment[] | null;
}

export function isSameAccountIdentity(
  a: { uid?: string | null; email?: string | null } | null | undefined,
  b: { uid?: string | null; email?: string | null } | null | undefined
): boolean {
  if (!a || !b) return false;
  const uidA = typeof a.uid === 'string' ? a.uid.trim() : '';
  const uidB = typeof b.uid === 'string' ? b.uid.trim() : '';
  if (uidA && uidB && uidA === uidB) return true;
  const emailA = typeof a.email === 'string' ? a.email.trim().toLowerCase() : '';
  const emailB = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  return Boolean(emailA && emailB && emailA === emailB);
}

/**
 * Determines whether `actor` is allowed to activate/deactivate Portal Access
 * for `target` in the User Directory and on the backend API.
 * Strictly blocks:
 *  - self-deactivation / self-toggling for ALL roles (including Super Admin, Admin, State Incharge, Project Manager, Team Member)
 *  - any action against Platform Owner (SUPER_ADMIN)
 *  - peer or higher-level roles (except Admin over another non-owner Admin)
 *  - targets outside actor's assigned organization / project scope
 */
export function canControlTeamMemberAccess(
  actor: AccessControlUserLike | null | undefined,
  target: AccessControlUserLike | null | undefined,
  options?: { appOwnerEmail?: string | null }
): boolean {
  if (!actor || !target) return false;
  if (actor.isActive === false) return false;
  if (isSameAccountIdentity(actor, target)) return false;

  const ownerEmail = options?.appOwnerEmail?.trim().toLowerCase() || '';
  const targetEmail = typeof target.email === 'string' ? target.email.trim().toLowerCase() : '';
  if (target.isPlatformOwner === true) return false;
  if (ownerEmail && targetEmail && targetEmail === ownerEmail) return false;

  const allowedSubordinateRoles = getSubordinateTeamRoles(actor.role);
  if (!allowedSubordinateRoles.includes(target.role)) return false;

  if (actor.role === 'admin') {
    return true;
  }

  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  const targetOrgIds = getEffectiveAssignedOrgIds(target);
  if (!hasOverlappingOrgScope(actorOrgIds, targetOrgIds)) {
    return false;
  }

  if (actor.role === 'project_manager' || actor.role === 'team_member') {
    const actorProjectIds = Array.from(
      new Set((actor.assignedProjectIds || []).map((pid) => pid.trim()).filter(Boolean))
    );
    const targetProjectIds = Array.from(
      new Set((target.assignedProjectIds || []).map((pid) => pid.trim()).filter(Boolean))
    );
    if (
      actorProjectIds.length > 0 &&
      targetProjectIds.length > 0 &&
      !targetProjectIds.some((pid) => actorProjectIds.includes(pid))
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Determines whether `actor` can activate/deactivate Data Entry Permission (`accessMode`)
 * for `target`. Applies to all subordinate non-admin team members.
 */
export function canControlDataEntryForTarget(
  actor: AccessControlUserLike | null | undefined,
  target: AccessControlUserLike | null | undefined,
  options?: { appOwnerEmail?: string | null }
): boolean {
  if (!canControlTeamMemberAccess(actor, target, options)) return false;
  return Boolean(target && target.role !== 'admin');
}

export function getEffectivePermissions(
  profile:
    | {
        role: SecurityRole;
        accessMode?: AccessMode | null;
        viewForms?: string[] | null;
        editForms?: string[] | null;
        hiddenForms?: string[] | null;
        canCreateTempForms?: boolean | null;
        canCreateFieldWorkers?: boolean | null;
        canAssignVillagesToFieldWorkers?: boolean | null;
      }
    | null
    | undefined
): RolePermissions {
  const base = getRoleMetadata(profile?.role || 'field_worker').permissions;
  if (!profile) return base;

  if (profile.role === 'team_member') {
    const canCreateTemp = Boolean(profile.canCreateTempForms);
    const canCreateFw = Boolean(profile.canCreateFieldWorkers);
    const canAssignVillageFw = Boolean(profile.canAssignVillagesToFieldWorkers);
    const canManageFw = canCreateFw || canAssignVillageFw;
    const hasExplicitFormRules =
      (Array.isArray(profile.editForms) && profile.editForms.length > 0) ||
      (Array.isArray(profile.viewForms) && profile.viewForms.length > 0);
    const canWriteAnyForm =
      profile.accessMode !== 'view_only' &&
      (!hasExplicitFormRules ||
        (Array.isArray(profile.editForms) && profile.editForms.length > 0));

    return {
      ...base,
      canCreateRecords: canWriteAnyForm,
      canEditAnyRecord: canWriteAnyForm,
      canEditOwnRecords: canWriteAnyForm,
      canDeleteRecords: false,
      canDesignTempForms: profile.accessMode !== 'view_only' && canCreateTemp,
      canCreateFieldWorker: canCreateFw,
      canAssignVillageToFieldWorker: canAssignVillageFw,
      canManageFieldWorkers: canManageFw,
      canViewUsers: true,
      canViewProjectAuditAndTeam: true,
      canManageProjects: canManageFw,
    };
  }

  if (profile.role !== 'admin' && profile.accessMode === 'view_only') {
    return {
      ...base,
      canCreateRecords: false,
      canEditAnyRecord: false,
      canEditOwnRecords: false,
      canDeleteRecords: false,
      canDesignTempForms: false,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageUsers: false,
      canCreateFieldWorker: false,
      canAssignVillageToFieldWorker: false,
      canManageFieldWorkers: false,
    };
  }
  return base;
}

export function isViewOnlyProfile(
  profile:
    | {
        role: SecurityRole;
        accessMode?: AccessMode | null;
        viewForms?: string[] | null;
        editForms?: string[] | null;
      }
    | null
    | undefined
): boolean {
  if (!profile || profile.role === 'admin') return false;
  if (profile.accessMode === 'view_only') return true;
  if (
    profile.role === 'team_member' &&
    Array.isArray(profile.viewForms) &&
    profile.viewForms.length > 0 &&
    (!Array.isArray(profile.editForms) || profile.editForms.length === 0)
  ) {
    return true;
  }
  return false;
}

export function canAccessThemeCategory(
  profile:
    | {
        role: SecurityRole;
        assignedThemes?: string[] | null;
      }
    | null
    | undefined,
  categoryId: string,
  categoryLabel?: string
): boolean {
  if (!profile || profile.role === 'admin') return true;
  const assigned = Array.isArray(profile.assignedThemes)
    ? profile.assignedThemes.map((t) => t.trim().toLowerCase()).filter(Boolean)
    : [];
  if (assigned.length === 0) return true;
  const idLower = categoryId.trim().toLowerCase();
  const labelLower = (categoryLabel || '').trim().toLowerCase();
  return assigned.includes(idLower) || (Boolean(labelLower) && assigned.includes(labelLower));
}

export function canAccessForm(
  profile:
    | {
        role: SecurityRole;
        assignedForms?: string[] | null;
        assignedThemes?: string[] | null;
        viewForms?: string[] | null;
        editForms?: string[] | null;
        hiddenForms?: string[] | null;
        canCreateTempForms?: boolean | null;
      }
    | null
    | undefined,
  formKey: string,
  customCategoryOverrides?: Record<string, FormCategoryId>
): boolean {
  if (!profile || profile.role === 'admin') return true;

  if (formKey === 'cra') {
    return CRA_SUBFORM_KEYS.some((subKey) =>
      canAccessForm(profile, subKey, customCategoryOverrides)
    );
  }

  const isCraSubForm = CRA_SUBFORM_KEYS.includes(
    formKey as (typeof CRA_SUBFORM_KEYS)[number]
  );

  const hiddenForms = Array.isArray(profile.hiddenForms)
    ? profile.hiddenForms.map((f) => f.trim()).filter(Boolean)
    : [];
  if (hiddenForms.includes(formKey) || (isCraSubForm && hiddenForms.includes('cra'))) {
    return false;
  }

  if (formKey === 'tempForms' && profile.role === 'team_member' && profile.canCreateTempForms) {
    return true;
  }

  const viewForms = Array.isArray(profile.viewForms)
    ? profile.viewForms.map((f) => f.trim()).filter(Boolean)
    : [];
  const editForms = Array.isArray(profile.editForms)
    ? profile.editForms.map((f) => f.trim()).filter(Boolean)
    : [];

  if (viewForms.length > 0 || editForms.length > 0) {
    if (
      formKey === 'financeCostCentres' &&
      !viewForms.includes('financeCostCentres') &&
      !editForms.includes('financeCostCentres')
    ) {
      return (
        viewForms.includes('financeMasters') ||
        editForms.includes('financeMasters') ||
        viewForms.includes('financeExpenses') ||
        editForms.includes('financeExpenses') ||
        viewForms.includes('financeBudgets') ||
        editForms.includes('financeBudgets') ||
        viewForms.includes('financeWorkOrders') ||
        editForms.includes('financeWorkOrders') ||
        viewForms.includes('financePurchaseOrders') ||
        editForms.includes('financePurchaseOrders')
      );
    }
    return (
      viewForms.includes(formKey) ||
      editForms.includes(formKey) ||
      (isCraSubForm && (viewForms.includes('cra') || editForms.includes('cra')))
    );
  }

  const assignedForms = Array.isArray(profile.assignedForms)
    ? profile.assignedForms.map((f) => f.trim()).filter(Boolean)
    : [];
  const assignedThemes = Array.isArray(profile.assignedThemes)
    ? profile.assignedThemes.map((t) => t.trim().toLowerCase()).filter(Boolean)
    : [];

  if (assignedForms.length === 0 && assignedThemes.length === 0) {
    return true;
  }

  if (assignedForms.length > 0) {
    if (formKey === 'financeCostCentres' && !assignedForms.includes('financeCostCentres')) {
      return (
        assignedForms.includes('financeMasters') ||
        assignedForms.includes('financeExpenses') ||
        assignedForms.includes('financeBudgets') ||
        assignedForms.includes('financeWorkOrders') ||
        assignedForms.includes('financePurchaseOrders')
      );
    }
    return (
      assignedForms.includes(formKey) ||
      (isCraSubForm && assignedForms.includes('cra'))
    );
  }

  if (formKey === 'tempForms') return true;
  const catId =
    customCategoryOverrides?.[formKey] ||
    DEFAULT_FORM_CATEGORY_MAP[formKey] ||
    ASSIGNABLE_FORMS.find((f) => f.key === formKey)?.categoryId;
  if (!catId) return true;
  const catDef = FORM_CATEGORIES.find((c) => c.id === catId);
  return canAccessThemeCategory(profile, catId, catDef?.label);
}

/**
 * Checks whether the profile is allowed to Fill / Create / Edit data in a specific form.
 * Enforces Level 2.1 Team Member per-form View vs Edit-or-Fill vs Hide checkboxes.
 */
export function canEditForm(
  profile:
    | {
        role: SecurityRole;
        accessMode?: AccessMode | null;
        assignedForms?: string[] | null;
        assignedThemes?: string[] | null;
        viewForms?: string[] | null;
        editForms?: string[] | null;
        hiddenForms?: string[] | null;
        canCreateTempForms?: boolean | null;
      }
    | null
    | undefined,
  formKey: string,
  customCategoryOverrides?: Record<string, FormCategoryId>
): boolean {
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  if (formKey === 'cra') {
    return CRA_SUBFORM_KEYS.some((subKey) =>
      canEditForm(profile, subKey, customCategoryOverrides)
    );
  }
  if (!canAccessForm(profile, formKey, customCategoryOverrides)) return false;

  const isCraSubForm = CRA_SUBFORM_KEYS.includes(
    formKey as (typeof CRA_SUBFORM_KEYS)[number]
  );

  const hiddenForms = Array.isArray(profile.hiddenForms)
    ? profile.hiddenForms.map((f) => f.trim()).filter(Boolean)
    : [];
  if (hiddenForms.includes(formKey) || (isCraSubForm && hiddenForms.includes('cra'))) {
    return false;
  }

  if (profile.accessMode === 'view_only') return false;

  const viewForms = Array.isArray(profile.viewForms)
    ? profile.viewForms.map((f) => f.trim()).filter(Boolean)
    : [];
  const editForms = Array.isArray(profile.editForms)
    ? profile.editForms.map((f) => f.trim()).filter(Boolean)
    : [];

  if (formKey === 'tempForms' && profile.role === 'team_member' && profile.canCreateTempForms) {
    return true;
  }

  if (editForms.length > 0 || viewForms.length > 0) {
    if (
      formKey === 'financeCostCentres' &&
      !editForms.includes('financeCostCentres') &&
      !viewForms.includes('financeCostCentres')
    ) {
      return editForms.includes('financeMasters');
    }
    return editForms.includes(formKey) || (isCraSubForm && editForms.includes('cra'));
  }

  return true;
}

export function isVillageInList(
  assignedVillages: string[] | undefined | null,
  village: string | undefined | null
): boolean {
  if (!assignedVillages || assignedVillages.length === 0) return false;
  const target = String(village || '').trim().toLowerCase();
  if (!target) return false;
  return assignedVillages.some((v) => String(v || '').trim().toLowerCase() === target);
}

export function getEffectiveAssignedOrgIds(
  profile:
    | {
        role?: SecurityRole | string | null;
        organizationId?: string | null;
        assignedOrganizationIds?: string[] | null;
        scopedRoleAssignments?: ScopedRoleAssignment[] | null;
      }
    | null
    | undefined
): string[] {
  if (!profile || profile.role === 'admin') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(profile.assignedOrganizationIds)) {
    for (const raw of profile.assignedOrganizationIds) {
      if (typeof raw !== 'string') continue;
      const clean = raw.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= 30) break;
    }
  }
  if (typeof profile.organizationId === 'string') {
    const clean = profile.organizationId.trim();
    if (clean && !seen.has(clean) && out.length < 30) {
      seen.add(clean);
      out.push(clean);
    }
  }
  if (Array.isArray(profile.scopedRoleAssignments)) {
    for (const item of profile.scopedRoleAssignments) {
      const clean = typeof item?.organizationId === 'string' ? item.organizationId.trim() : '';
      if (!clean || seen.has(clean) || out.length >= 30) continue;
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function createEmptyScopedRoleAssignment(
  defaultRole: SecurityRole = 'field_worker',
  defaultAccessMode: AccessMode = 'edit',
  index = 0
): ScopedRoleAssignment {
  return {
    id: `scope_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: '',
    organizationName: '',
    projectId: '',
    projectName: '',
    role: defaultRole,
    accessMode: defaultRole === 'admin' ? 'edit' : defaultAccessMode,
  };
}

export function sanitizeScopedRoleAssignments(input: unknown): ScopedRoleAssignment[] {
  if (!Array.isArray(input)) return [];
  const out: ScopedRoleAssignment[] = [];
  const seenScopeKeys = new Set<string>();

  for (let i = 0; i < input.length && out.length < 30; i++) {
    const raw = input[i];
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (!isValidSecurityRole(item.role)) continue;

    const rawOrgId = typeof item.organizationId === 'string' ? item.organizationId.trim().slice(0, 128) : '';
    const organizationId = rawOrgId && /^[a-zA-Z0-9_-]+$/.test(rawOrgId) ? rawOrgId : '';

    const rawProjId = typeof item.projectId === 'string' ? item.projectId.trim().slice(0, 128) : '';
    const projectId = rawProjId && /^[a-zA-Z0-9_-]+$/.test(rawProjId) ? rawProjId : '';

    // Must target at least a specific Organization or a specific Project
    if (!organizationId && !projectId) continue;

    const scopeKey = `${organizationId}::${projectId}`;
    if (seenScopeKeys.has(scopeKey)) continue;
    seenScopeKeys.add(scopeKey);

    const role = item.role;
    const accessMode: AccessMode =
      role === 'admin'
        ? 'edit'
        : isValidAccessMode(item.accessMode)
          ? item.accessMode
          : 'edit';

    const organizationName =
      typeof item.organizationName === 'string'
        ? item.organizationName.trim().slice(0, 200)
        : '';
    const projectName =
      typeof item.projectName === 'string'
        ? item.projectName.trim().slice(0, 200)
        : '';

    out.push({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `scope_${i + 1}`,
      organizationId,
      organizationName,
      projectId,
      projectName,
      role,
      accessMode,
    });
  }

  return out;
}

export function getHighestRoleFromAssignments(
  baseRole: SecurityRole,
  assignments?: ScopedRoleAssignment[] | null,
  allowedRoles?: SecurityRole[]
): SecurityRole {
  const candidates: SecurityRole[] = [baseRole];
  if (Array.isArray(assignments)) {
    for (const item of assignments) {
      if (isValidSecurityRole(item.role)) {
        candidates.push(item.role);
      }
    }
  }
  const filtered =
    allowedRoles && allowedRoles.length > 0
      ? candidates.filter((r) => allowedRoles.includes(r))
      : candidates;
  if (filtered.length === 0) return baseRole;
  return filtered.reduce((highest, current) =>
    ROLE_HIERARCHY[current].level > ROLE_HIERARCHY[highest].level ? current : highest
  );
}

export function hasRoleInProfileOrScopes(
  role: SecurityRole,
  targetRole: SecurityRole,
  scopedRoleAssignments?: ScopedRoleAssignment[] | null
): boolean {
  if (role === targetRole) return true;
  if (!Array.isArray(scopedRoleAssignments)) return false;
  return scopedRoleAssignments.some((a) => a.role === targetRole);
}

export function resolveScopedAssignmentForContext(
  assignments: ScopedRoleAssignment[] | null | undefined,
  activeOrganizationId?: string | null,
  activeProjectId?: string | null
): ScopedRoleAssignment | null {
  if (!Array.isArray(assignments) || assignments.length === 0) return null;
  const orgId =
    activeOrganizationId && activeOrganizationId !== 'ALL'
      ? activeOrganizationId.trim()
      : '';
  const projId =
    activeProjectId && activeProjectId !== 'ALL'
      ? activeProjectId.trim()
      : '';

  if (projId) {
    // 1. Exact project + org match
    if (orgId) {
      const exactBoth = assignments.find(
        (a) => a.projectId === projId && a.organizationId === orgId
      );
      if (exactBoth) return exactBoth;
    }
    // 2. Exact project match (any org)
    const exactProj = assignments.find((a) => a.projectId === projId);
    if (exactProj) return exactProj;

    // 3. Fallback to org-level assignment (all projects in org)
    if (orgId) {
      const orgWide = assignments.find(
        (a) => a.organizationId === orgId && !a.projectId
      );
      if (orgWide) return orgWide;
    }
    return null;
  }

  if (orgId) {
    // 1. Exact org-wide assignment
    const orgWide = assignments.find(
      (a) => a.organizationId === orgId && !a.projectId
    );
    if (orgWide) return orgWide;

    // 2. Highest-privilege assignment within that organization
    const inOrg = assignments.filter((a) => a.organizationId === orgId);
    if (inOrg.length > 0) {
      return inOrg.reduce((best, curr) => {
        const bestLevel = ROLE_HIERARCHY[best.role].level;
        const currLevel = ROLE_HIERARCHY[curr.role].level;
        if (currLevel !== bestLevel) {
          return currLevel > bestLevel ? curr : best;
        }
        return curr.accessMode === 'edit' && best.accessMode !== 'edit' ? curr : best;
      });
    }
  }

  return null;
}

export function resolveEffectiveProfileForScope<
  T extends {
    role: SecurityRole;
    accessMode?: AccessMode | null;
    scopedRoleAssignments?: ScopedRoleAssignment[] | null;
  }
>(
  profile: T | null | undefined,
  activeOrganizationId?: string | null,
  activeProjectId?: string | null
): { profile: T | null; activeScopedAssignment: ScopedRoleAssignment | null } {
  if (!profile) {
    return { profile: null, activeScopedAssignment: null };
  }
  const assignments = profile.scopedRoleAssignments;
  if (!Array.isArray(assignments) || assignments.length === 0) {
    return { profile, activeScopedAssignment: null };
  }
  const matched = resolveScopedAssignmentForContext(
    assignments,
    activeOrganizationId,
    activeProjectId
  );
  if (!matched) {
    return { profile, activeScopedAssignment: null };
  }
  const topLevelViewOnly = profile.role !== 'admin' && profile.accessMode === 'view_only';
  return {
    profile: {
      ...profile,
      role: matched.role,
      accessMode:
        matched.role === 'admin'
          ? 'edit'
          : topLevelViewOnly
            ? 'view_only'
            : matched.accessMode,
    },
    activeScopedAssignment: matched,
  };
}

export function canAccessOrganization(
  role: SecurityRole,
  assignedOrgIds: string[] | undefined | null,
  organizationId?: string | null
): boolean {
  if (role === 'admin') return true;
  if (!assignedOrgIds || assignedOrgIds.length === 0) return true;
  const target = typeof organizationId === 'string' ? organizationId.trim() : '';
  if (!target) return false;
  return assignedOrgIds.includes(target);
}

export function hasOverlappingOrgScope(
  actorOrgIds: string[],
  targetOrgIds: string[]
): boolean {
  if (actorOrgIds.length === 0) return true;
  if (targetOrgIds.length === 0) return true;
  return targetOrgIds.some((id) => actorOrgIds.includes(id));
}

export function canAccessProject(
  role: SecurityRole,
  assignedProjectIds: string[] | undefined | null,
  projectId?: string | null
): boolean {
  if (role === 'admin') return true;
  if (!assignedProjectIds || assignedProjectIds.length === 0) return true;
  if (!projectId) return false;
  return assignedProjectIds.includes(projectId);
}

/**
 * Checks whether the role is authorized to create or edit records in the given village.
 * Admin, State Incharge, Project Manager, and Team Member (unless restricted to specific villages)
 * can operate across villages in their org/project scope.
 * Field Workers can write/edit ONLY in their own assigned village(s) (or any if none explicitly restricted).
 */
export function canAccessVillage(
  role: SecurityRole,
  assignedVillages: string[],
  village: string
): boolean {
  if (role === 'admin' || role === 'state_incharge' || role === 'project_manager') {
    return true;
  }
  if (!assignedVillages || assignedVillages.length === 0) return true;
  return isVillageInList(assignedVillages, village);
}

export function canModifyRecord(
  role: SecurityRole,
  userUid: string,
  assignedVillages: string[],
  recordVillage: string,
  recordCreatedByUid?: string | null,
  assignedProjectIds?: string[] | null,
  recordProjectId?: string | null,
  accessMode?: AccessMode | null
): boolean {
  if (role !== 'admin' && accessMode === 'view_only') {
    return false;
  }
  if (!canAccessProject(role, assignedProjectIds, recordProjectId)) {
    return false;
  }
  const perms = getRoleMetadata(role).permissions;
  if (role === 'team_member') {
    return canAccessVillage(role, assignedVillages, recordVillage);
  }
  if (perms.canEditAnyRecord) {
    return true;
  }
  if (role === 'field_worker') {
    if (assignedVillages && assignedVillages.length > 0) {
      return isVillageInList(assignedVillages, recordVillage);
    }
    return Boolean(recordCreatedByUid && recordCreatedByUid === userUid);
  }
  if (perms.canEditOwnRecords && recordCreatedByUid && recordCreatedByUid === userUid) {
    return canAccessVillage(role, assignedVillages, recordVillage);
  }
  return false;
}

export function canEditRecordForProfile(
  profile: {
    role: SecurityRole;
    uid: string;
    assignedVillages: string[];
    assignedProjectIds?: string[];
    accessMode?: AccessMode | null;
    assignedForms?: string[] | null;
    assignedThemes?: string[] | null;
    viewForms?: string[] | null;
    editForms?: string[] | null;
    hiddenForms?: string[] | null;
    canCreateTempForms?: boolean | null;
  } | null | undefined,
  record: {
    village?: string | null;
    createdByUid?: string | null;
    projectId?: string | null;
  } | null | undefined,
  formKey?: string
): boolean {
  if (!profile || !record) return false;
  if (isViewOnlyProfile(profile)) return false;
  if (formKey && !canEditForm(profile, formKey)) return false;
  return canModifyRecord(
    profile.role,
    profile.uid,
    profile.assignedVillages || [],
    String(record.village || ''),
    record.createdByUid,
    profile.assignedProjectIds,
    record.projectId,
    profile.accessMode
  );
}
