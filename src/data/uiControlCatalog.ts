/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FORM_CATEGORIES, type FormCategoryId } from './formCategories';
import {
  CROP_ROTATION_FORM_KEY,
  CROP_ROTATION_FORM_LABEL,
  MIXED_INTERCROPPING_FORM_KEY,
  MIXED_INTERCROPPING_FORM_LABEL,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
  SOIL_HEALTH_CARD_FORM_KEY,
  SOIL_HEALTH_CARD_FORM_LABEL,
} from './dynamicFormConsole';

export type CssUnit = 'px' | 'rem';

export interface CssSizeSpec {
  value: number;
  unit: CssUnit;
}

export interface SidebarColorsConfig {
  bg: string;
  text: string;
  activeBg: string;
  activeText: string;
}

export interface HeaderColorsConfig {
  bg: string;
  text: string;
}

export interface FieldColorsConfig {
  bg: string;
  text: string;
  label: string;
  border: string;
}

export interface PlatformUiColorsConfig {
  sidebar: SidebarColorsConfig;
  header: HeaderColorsConfig;
  field: FieldColorsConfig;
  headerByForm: Record<string, Partial<HeaderColorsConfig>>;
  fieldByForm: Record<string, Partial<FieldColorsConfig>>;
  fieldByTarget: Record<string, Partial<FieldColorsConfig>>;
}

export interface LayoutTypographyTokenSet {
  fontHeading: CssSizeSpec;
  fontBody: CssSizeSpec;
  fontLabel: CssSizeSpec;
  fontTableCell: CssSizeSpec;
  paddingCard: CssSizeSpec;
  paddingInput: CssSizeSpec;
  paddingTableCell: CssSizeSpec;
  gapField: CssSizeSpec;
  gapGridRow: CssSizeSpec;
  gapSection: CssSizeSpec;
}

export type PartialLayoutTypographyTokenSet = Partial<LayoutTypographyTokenSet>;

export interface PlatformUiLayoutTypographyConfig {
  global: LayoutTypographyTokenSet;
  scopeOverrides: Record<string, PartialLayoutTypographyTokenSet>;
}

export interface FormVisibilityRule {
  hidden: boolean;
  disabled: boolean;
  disabledMessage: string;
}

export type FieldRequirementOverride = 'required' | 'optional';

export interface PlatformUiConfig {
  id: string;
  version: number;
  colorsConfig: PlatformUiColorsConfig;
  layoutTypographyConfig: PlatformUiLayoutTypographyConfig;
  formVisibilityConfig: Record<string, FormVisibilityRule>;
  fieldValidationConfig: Record<string, Record<string, FieldRequirementOverride>>;
  updatedByEmail: string;
  updatedAt: string;
}

export interface FormFieldCatalogItem {
  key: string;
  label: string;
  defaultRequired: boolean;
  lockedRequired: boolean;
  aliases?: string[];
  lockReason?: string;
}

export interface FormTargetCatalogItem {
  key: string;
  label: string;
  shortLabel: string;
  categoryId: FormCategoryId | 'core_systems' | 'custom_forms';
  categoryLabel: string;
  supportsFieldValidation: boolean;
  supportsHideShow: boolean;
  supportsEnableDisable: boolean;
}

export interface ColumnCellTargetOption {
  key: string;
  label: string;
  kind: 'column' | 'cell';
  selectorHint: string;
}

export const DEFAULT_DISABLED_FORM_MESSAGE =
  'Temporarily disabled by Administrator. Please contact your System Administrator for assistance.';

export const DEFAULT_PLATFORM_UI_CONFIG: PlatformUiConfig = {
  id: 'default',
  version: 1,
  colorsConfig: {
    sidebar: {
      bg: '#99B1FF',
      text: '#0F172A',
      activeBg: '#2563EB',
      activeText: '#FFFFFF',
    },
    header: {
      bg: '#99B1FF',
      text: '#0F172A',
    },
    field: {
      bg: '#FFFFFF',
      text: '#0F172A',
      label: '#334155',
      border: '#CBD5E1',
    },
    headerByForm: {},
    fieldByForm: {},
    fieldByTarget: {},
  },
  layoutTypographyConfig: {
    global: {
      fontHeading: { value: 18, unit: 'px' },
      fontBody: { value: 14, unit: 'px' },
      fontLabel: { value: 12, unit: 'px' },
      fontTableCell: { value: 12, unit: 'px' },
      paddingCard: { value: 20, unit: 'px' },
      paddingInput: { value: 8, unit: 'px' },
      paddingTableCell: { value: 10, unit: 'px' },
      gapField: { value: 12, unit: 'px' },
      gapGridRow: { value: 16, unit: 'px' },
      gapSection: { value: 24, unit: 'px' },
    },
    scopeOverrides: {},
  },
  formVisibilityConfig: {},
  fieldValidationConfig: {},
  updatedByEmail: '',
  updatedAt: '',
};

const CATEGORY_LABEL_MAP = new Map<string, string>([
  ['core_systems', 'Core Systems & Dashboards'],
  ['custom_forms', 'Custom Form Builder'],
  ...FORM_CATEGORIES.map((c) => [c.id, c.label] as [string, string]),
]);

export const UI_CATEGORY_FILTER_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'ALL', label: 'All Categories & Modules' },
  { id: 'core_systems', label: 'Core Systems & Dashboards' },
  ...FORM_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
  { id: 'custom_forms', label: 'Create Own Forms (Custom Builder)' },
];

export const FORM_TARGET_CATALOG: readonly FormTargetCatalogItem[] = [
  {
    key: 'dashboard',
    label: 'System Dashboard',
    shortLabel: 'Dashboard',
    categoryId: 'core_systems',
    categoryLabel: 'Core Systems & Dashboards',
    supportsFieldValidation: false,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'myDashboard',
    label: 'My Dashboard (BI & Reports)',
    shortLabel: 'My Dashboard',
    categoryId: 'core_systems',
    categoryLabel: 'Core Systems & Dashboards',
    supportsFieldValidation: false,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'allRecords',
    label: 'All Form Records Explorer',
    shortLabel: 'All Records',
    categoryId: 'core_systems',
    categoryLabel: 'Core Systems & Dashboards',
    supportsFieldValidation: false,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'projects',
    label: 'Organizations & Projects Setup',
    shortLabel: 'Orgs & Projects',
    categoryId: 'core_systems',
    categoryLabel: 'Core Systems & Dashboards',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'userDirectory',
    label: 'User Directory',
    shortLabel: 'User Directory',
    categoryId: 'core_systems',
    categoryLabel: 'Core Systems & Dashboards',
    supportsFieldValidation: false,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'security',
    label: 'Security & Team Access',
    shortLabel: 'Security & Access',
    categoryId: 'core_systems',
    categoryLabel: 'Core Systems & Dashboards',
    supportsFieldValidation: false,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'directory',
    label: 'Beneficiary Register (Master Directory)',
    shortLabel: 'Beneficiary Register',
    categoryId: 'master_governance',
    categoryLabel: CATEGORY_LABEL_MAP.get('master_governance') || 'Master & Governance',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'landRecords',
    label: 'Land Records Detail',
    shortLabel: 'Land Records Detail',
    categoryId: 'master_governance',
    categoryLabel: CATEGORY_LABEL_MAP.get('master_governance') || 'Master & Governance',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'locationDirectory',
    label: 'Location Directory (Bulk & Org/Office)',
    shortLabel: 'Location Directory',
    categoryId: 'master_governance',
    categoryLabel: CATEGORY_LABEL_MAP.get('master_governance') || 'Master & Governance',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: `cra:${CROP_ROTATION_FORM_KEY}`,
    label: CROP_ROTATION_FORM_LABEL,
    shortLabel: CROP_ROTATION_FORM_LABEL,
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: CATEGORY_LABEL_MAP.get('climate_resilient_agriculture') || 'Climate-Resilient Agriculture',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: `cra:${SOIL_HEALTH_CARD_FORM_KEY}`,
    label: SOIL_HEALTH_CARD_FORM_LABEL,
    shortLabel: SOIL_HEALTH_CARD_FORM_LABEL,
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: CATEGORY_LABEL_MAP.get('climate_resilient_agriculture') || 'Climate-Resilient Agriculture',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: `cra:${MIXED_INTERCROPPING_FORM_KEY}`,
    label: MIXED_INTERCROPPING_FORM_LABEL,
    shortLabel: MIXED_INTERCROPPING_FORM_LABEL,
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: CATEGORY_LABEL_MAP.get('climate_resilient_agriculture') || 'Climate-Resilient Agriculture',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: `cra:${ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY}`,
    label: ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
    shortLabel: 'Organic Fertilizers & Formulations',
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: CATEGORY_LABEL_MAP.get('climate_resilient_agriculture') || 'Climate-Resilient Agriculture',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'trainings',
    label: 'Form 2: Trainings & Meetings',
    shortLabel: 'Trainings & Meetings',
    categoryId: 'trainings_capacity_building',
    categoryLabel: CATEGORY_LABEL_MAP.get('trainings_capacity_building') || 'Trainings & Capacity Building',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'nutrition',
    label: 'Form 3: Health & Nutrition',
    shortLabel: 'Health & Nutrition',
    categoryId: 'healthcare_nutrition',
    categoryLabel: CATEGORY_LABEL_MAP.get('healthcare_nutrition') || 'Healthcare & Nutrition',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'convergence',
    label: 'Form 4: Convergence',
    shortLabel: 'Convergence',
    categoryId: 'convergence_govt_schemes',
    categoryLabel: CATEGORY_LABEL_MAP.get('convergence_govt_schemes') || 'Convergence & Government Schemes',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'sprinkler',
    label: 'Beneficiary Cash Contribution Register',
    shortLabel: 'Cash Contribution',
    categoryId: 'sustainable_agriculture',
    categoryLabel: CATEGORY_LABEL_MAP.get('sustainable_agriculture') || 'Sustainable Agriculture',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'cropDemo',
    label: 'Form 8: Crop Demo Sheet',
    shortLabel: 'Crop Demo Sheet',
    categoryId: 'sustainable_agriculture',
    categoryLabel: CATEGORY_LABEL_MAP.get('sustainable_agriculture') || 'Sustainable Agriculture',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'waterBudget',
    label: 'Form 9: Water Budget',
    shortLabel: 'Water Budget',
    categoryId: 'watershed_development',
    categoryLabel: CATEGORY_LABEL_MAP.get('watershed_development') || 'Watershed Development',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'netPlan',
    label: 'Form 10: भूमि नियोजन पत्रिका (Net Plan)',
    shortLabel: 'Net Plan',
    categoryId: 'watershed_development',
    categoryLabel: CATEGORY_LABEL_MAP.get('watershed_development') || 'Watershed Development',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'rainfall',
    label: 'Form 11: Daily Rainfall Log',
    shortLabel: 'Daily Rainfall Log',
    categoryId: 'watershed_development',
    categoryLabel: CATEGORY_LABEL_MAP.get('watershed_development') || 'Watershed Development',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'dugwell',
    label: 'Form 12: Dugwell Water Level',
    shortLabel: 'Dugwell Water Level',
    categoryId: 'watershed_development',
    categoryLabel: CATEGORY_LABEL_MAP.get('watershed_development') || 'Watershed Development',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'waterStorageStructure',
    label: 'Water Storage Structure (WHS) Details',
    shortLabel: 'Water Storage Structure (WHS)',
    categoryId: 'watershed_development',
    categoryLabel: CATEGORY_LABEL_MAP.get('watershed_development') || 'Watershed Development',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'swcWork',
    label: 'Soil & Water Conservation (SWC) Works',
    shortLabel: 'SWC Works',
    categoryId: 'watershed_development',
    categoryLabel: CATEGORY_LABEL_MAP.get('watershed_development') || 'Watershed Development',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'cropCutting',
    label: 'Form 13: Crop Cutting Data',
    shortLabel: 'Crop Cutting Data',
    categoryId: 'sustainable_agriculture',
    categoryLabel: CATEGORY_LABEL_MAP.get('sustainable_agriculture') || 'Sustainable Agriculture',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'kharifCropSurvey',
    label: 'Kharif Crop & Area Survey',
    shortLabel: 'Kharif Crop Survey',
    categoryId: 'surveys',
    categoryLabel: CATEGORY_LABEL_MAP.get('surveys') || 'Surveys',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'rabiCropSurvey',
    label: 'Rabi Crop & Area Survey',
    shortLabel: 'Rabi Crop Survey',
    categoryId: 'surveys',
    categoryLabel: CATEGORY_LABEL_MAP.get('surveys') || 'Surveys',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'zaidCropSurvey',
    label: 'Zaid Crop & Area Survey',
    shortLabel: 'Zaid Crop Survey',
    categoryId: 'surveys',
    categoryLabel: CATEGORY_LABEL_MAP.get('surveys') || 'Surveys',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeGrants',
    label: 'Finance: Grants & Fund Receipts',
    shortLabel: 'Grants & Receipts',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeMasters',
    label: 'Finance: Budget Head, Sub-Head & Activity Master',
    shortLabel: 'Head & Activity Master',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeCostCentres',
    label: 'Finance: Cost Categories & Centres',
    shortLabel: 'Cost Categories & Centres',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeBudgets',
    label: 'Finance: Budget Master',
    shortLabel: 'Budget Master',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeExpenses',
    label: 'Finance: Expense Entry',
    shortLabel: 'Expense Entry',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeBeneficiaryAccounts',
    label: 'Finance: Beneficiary Account',
    shortLabel: 'Beneficiary Account',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeVendorAccounts',
    label: 'Finance: Vendor Accounts',
    shortLabel: 'Vendor Accounts',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financeWorkOrders',
    label: 'Finance: Work Order Book',
    shortLabel: 'Work Order Book',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'financePurchaseOrders',
    label: 'Finance: Purchase Order Book',
    shortLabel: 'Purchase Order Book',
    categoryId: 'finance_grants_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('finance_grants_management') || 'Finance & Grants Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'inventoryGodowns',
    label: 'Inventory: Godown & Store Master',
    shortLabel: 'Godown & Store Master',
    categoryId: 'inventory_stock_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('inventory_stock_management') || 'Inventory & Stock Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'inventoryCatalog',
    label: 'Inventory: Item & Asset Catalog (Stock Inward)',
    shortLabel: 'Item & Stock Inward',
    categoryId: 'inventory_stock_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('inventory_stock_management') || 'Inventory & Stock Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'inventoryTransfers',
    label: 'Inventory: Stock & Asset Transfer (Shifting)',
    shortLabel: 'Stock & Asset Transfer',
    categoryId: 'inventory_stock_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('inventory_stock_management') || 'Inventory & Stock Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'inventoryAllocations',
    label: 'Inventory: Village & Beneficiary Allocation',
    shortLabel: 'Beneficiary Allocation',
    categoryId: 'inventory_stock_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('inventory_stock_management') || 'Inventory & Stock Management',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'inventoryReports',
    label: 'Inventory: Stock & Asset Ledger Reports',
    shortLabel: 'Stock & Asset Reports',
    categoryId: 'inventory_stock_management',
    categoryLabel: CATEGORY_LABEL_MAP.get('inventory_stock_management') || 'Inventory & Stock Management',
    supportsFieldValidation: false,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
  {
    key: 'tempForms',
    label: 'Create Own Forms (Custom Builder)',
    shortLabel: 'Create Own Forms',
    categoryId: 'custom_forms',
    categoryLabel: 'Custom Form Builder',
    supportsFieldValidation: true,
    supportsHideShow: true,
    supportsEnableDisable: true,
  },
] as const;

export const COMMON_CORE_GEO_FIELDS: FormFieldCatalogItem[] = [
  {
    key: 'organizationId',
    label: 'Organization',
    defaultRequired: true,
    lockedRequired: true,
    aliases: ['organizationName'],
    lockReason: 'Tenant isolation key',
  },
  {
    key: 'projectId',
    label: 'Project',
    defaultRequired: true,
    lockedRequired: true,
    aliases: ['projectName', 'nameOfProject'],
    lockReason: 'Project isolation key',
  },
  {
    key: 'stateName',
    label: 'State',
    defaultRequired: true,
    lockedRequired: true,
    aliases: ['state'],
    lockReason: 'Geographic hierarchy key',
  },
  {
    key: 'districtName',
    label: 'District',
    defaultRequired: true,
    lockedRequired: true,
    aliases: ['district', 'dist'],
    lockReason: 'Geographic hierarchy key',
  },
  {
    key: 'blockName',
    label: 'Block',
    defaultRequired: false,
    lockedRequired: false,
    aliases: ['block'],
  },
  {
    key: 'gramPanchayat',
    label: 'Gram Panchayat',
    defaultRequired: false,
    lockedRequired: false,
    aliases: ['gp'],
  },
  {
    key: 'village',
    label: 'Village',
    defaultRequired: true,
    lockedRequired: true,
    aliases: ['villageName'],
    lockReason: 'Village RBAC scoping key',
  },
];

const SURVEY_COMMON_FIELDS: FormFieldCatalogItem[] = [
  {
    key: 'uniqueId',
    label: 'Beneficiary / Member Unique ID',
    defaultRequired: true,
    lockedRequired: true,
    aliases: ['Unique ID'],
    lockReason: 'Core farmer identifier',
  },
  {
    key: 'farmerName',
    label: 'Beneficiary / Farmer Name',
    defaultRequired: true,
    lockedRequired: true,
    aliases: ['Farmer Name'],
    lockReason: 'Primary farmer name',
  },
  {
    key: 'surveyYear',
    label: 'Survey Year',
    defaultRequired: true,
    lockedRequired: false,
    aliases: ['Crop & area survey year'],
  },
  {
    key: 'khasraNumber',
    label: 'Khasra / Survey Number',
    defaultRequired: true,
    lockedRequired: true,
    lockReason: 'Land parcel primary key',
  },
  { key: 'gender', label: 'Gender', defaultRequired: false, lockedRequired: false },
  {
    key: 'fatherHusbandName',
    label: 'Father / Husband Name',
    defaultRequired: false,
    lockedRequired: false,
  },
  { key: 'category', label: 'Social Category', defaultRequired: false, lockedRequired: false },
  { key: 'mobileNo', label: 'Mobile Number', defaultRequired: false, lockedRequired: false },
  { key: 'aadhaarNo', label: 'Aadhaar Number', defaultRequired: false, lockedRequired: false },
  { key: 'soilType', label: 'Soil Type', defaultRequired: false, lockedRequired: false },
  {
    key: 'totalAreaHa',
    label: 'Total Area (ha)',
    defaultRequired: true,
    lockedRequired: false,
  },
  {
    key: 'totalAreaSownHa',
    label: 'Total Area Sown (ha)',
    defaultRequired: true,
    lockedRequired: false,
  },
  {
    key: 'numberOfCropsSown',
    label: 'Number of Crops Sown',
    defaultRequired: false,
    lockedRequired: false,
  },
  {
    key: 'totalProductionQuintal',
    label: 'Total Production (Quintal)',
    defaultRequired: false,
    lockedRequired: false,
  },
  {
    key: 'grossValueOfProduce',
    label: 'Gross Value of Produce (Rs)',
    defaultRequired: false,
    lockedRequired: false,
  },
  {
    key: 'costOfCultivation',
    label: 'Cost of Cultivation (Rs)',
    defaultRequired: false,
    lockedRequired: false,
  },
];

export const FORM_FIELD_CATALOG: Record<string, FormFieldCatalogItem[]> = {
  directory: [
    {
      key: 'familyUniqueId',
      label: 'Family Unique ID',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Household primary key',
    },
    {
      key: 'uniqueId',
      label: 'Member / Beneficiary Unique ID',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Member primary identifier',
    },
    {
      key: 'name',
      label: 'Beneficiary Name',
      defaultRequired: true,
      lockedRequired: true,
      aliases: ['beneficiaryName'],
      lockReason: 'Primary record name',
    },
    {
      key: 'village',
      label: 'Village',
      defaultRequired: true,
      lockedRequired: true,
      aliases: ['villageName'],
      lockReason: 'Village RBAC scoping key',
    },
    {
      key: 'fatherHusbandName',
      label: 'Father / Husband Name',
      defaultRequired: false,
      lockedRequired: false,
    },
    { key: 'relationWithHead', label: 'Relation with Head', defaultRequired: false, lockedRequired: false },
    { key: 'gender', label: 'Gender', defaultRequired: false, lockedRequired: false },
    { key: 'dob', label: 'Date of Birth', defaultRequired: false, lockedRequired: false },
    { key: 'age', label: 'Age', defaultRequired: false, lockedRequired: false },
    { key: 'category', label: 'Social Category', defaultRequired: false, lockedRequired: false },
    { key: 'education', label: 'Education', defaultRequired: false, lockedRequired: false },
    { key: 'occupation', label: 'Occupation', defaultRequired: false, lockedRequired: false },
    { key: 'samagraId', label: 'Samagra ID', defaultRequired: false, lockedRequired: false },
    { key: 'aadhaarNo', label: 'Aadhaar Number', defaultRequired: false, lockedRequired: false },
    { key: 'mobileNo', label: 'Mobile Number', defaultRequired: false, lockedRequired: false },
    { key: 'hamletTola', label: 'Hamlet / Tola', defaultRequired: false, lockedRequired: false },
    { key: 'pinCode', label: 'PIN Code', defaultRequired: false, lockedRequired: false },
  ],
  landRecords: [
    {
      key: 'uniqueId',
      label: 'Beneficiary Unique ID',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Farmer link key',
    },
    {
      key: 'farmerName',
      label: 'Farmer Name',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Primary farmer name',
    },
    {
      key: 'khasraNumber',
      label: 'Khasra Number',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Parcel primary key',
    },
    {
      key: 'village',
      label: 'Village',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Village RBAC scoping key',
    },
    { key: 'ownershipType', label: 'Land Ownership Type', defaultRequired: false, lockedRequired: false },
    { key: 'landType', label: 'Land Type (Irrigated/Unirrigated)', defaultRequired: false, lockedRequired: false },
    { key: 'totalLandHoldingHa', label: 'Total Land Holding (Ha)', defaultRequired: true, lockedRequired: false },
    { key: 'cultivableAreaHa', label: 'Cultivable Area (Ha)', defaultRequired: false, lockedRequired: false },
    { key: 'netSownAreaHa', label: 'Net Sown Area (Ha)', defaultRequired: false, lockedRequired: false },
    { key: 'irrigationStatus', label: 'Irrigation Status', defaultRequired: false, lockedRequired: false },
    { key: 'landSlope', label: 'Land Slope', defaultRequired: false, lockedRequired: false },
    { key: 'gpsCoordinates', label: 'GPS Coordinates', defaultRequired: false, lockedRequired: false },
  ],
  locationDirectory: [
    {
      key: 'stateName',
      label: 'State Name',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Geographic hierarchy key',
    },
    {
      key: 'districtName',
      label: 'District Name',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Geographic hierarchy key',
    },
    { key: 'tehsilName', label: 'Tehsil Name', defaultRequired: false, lockedRequired: false },
    { key: 'blockName', label: 'Block Name', defaultRequired: false, lockedRequired: false },
    { key: 'clusterName', label: 'Cluster Name', defaultRequired: false, lockedRequired: false },
    { key: 'gramPanchayat', label: 'Gram Panchayat', defaultRequired: false, lockedRequired: false },
    { key: 'villageName', label: 'Village Name', defaultRequired: false, lockedRequired: false },
    { key: 'cityTownName', label: 'City / Town Name', defaultRequired: false, lockedRequired: false },
  ],
  projects: [
    {
      key: 'name',
      label: 'Organization / Project Name',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Primary entity name',
    },
    {
      key: 'code',
      label: 'Organization / Project Code',
      defaultRequired: true,
      lockedRequired: true,
      lockReason: 'Primary entity code',
    },
    { key: 'headquartersDistrict', label: 'Headquarters District', defaultRequired: false, lockedRequired: false },
    { key: 'contactPerson', label: 'Contact Person', defaultRequired: false, lockedRequired: false },
    { key: 'contactEmail', label: 'Contact Email', defaultRequired: false, lockedRequired: false },
    { key: 'contactPhone', label: 'Contact Phone', defaultRequired: false, lockedRequired: false },
    { key: 'description', label: 'Description', defaultRequired: false, lockedRequired: false },
  ],
  [`cra:${CROP_ROTATION_FORM_KEY}`]: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'uniqueId', label: 'Unique ID', defaultRequired: true, lockedRequired: true, lockReason: 'Beneficiary key' },
    { key: 'nameOfFarmer', label: 'Name of Farmer', defaultRequired: true, lockedRequired: true, lockReason: 'Farmer name' },
    { key: 'year', label: 'Year', defaultRequired: true, lockedRequired: false },
    { key: 'season', label: 'Season', defaultRequired: true, lockedRequired: false },
    { key: 'activityName', label: 'Activity Name', defaultRequired: true, lockedRequired: false },
    { key: 'mobileNo', label: 'Mobile Number', defaultRequired: false, lockedRequired: false },
    { key: 'remark', label: 'Remark', defaultRequired: false, lockedRequired: false },
  ],
  [`cra:${SOIL_HEALTH_CARD_FORM_KEY}`]: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'uniqueId', label: 'Unique ID', defaultRequired: true, lockedRequired: true, lockReason: 'Beneficiary key' },
    { key: 'nameOfFarmer', label: 'Name of Farmer', defaultRequired: true, lockedRequired: true, lockReason: 'Farmer name' },
    { key: 'year', label: 'Year', defaultRequired: true, lockedRequired: false },
    { key: 'season', label: 'Season', defaultRequired: true, lockedRequired: false },
    { key: 'activityName', label: 'Sample / Card Reference', defaultRequired: true, lockedRequired: false },
    { key: 'remark', label: 'Lab Remark', defaultRequired: false, lockedRequired: false },
  ],
  [`cra:${MIXED_INTERCROPPING_FORM_KEY}`]: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'uniqueId', label: 'Unique ID', defaultRequired: true, lockedRequired: true, lockReason: 'Beneficiary key' },
    { key: 'nameOfFarmer', label: 'Name of Farmer', defaultRequired: true, lockedRequired: true, lockReason: 'Farmer name' },
    { key: 'year', label: 'Year', defaultRequired: true, lockedRequired: false },
    { key: 'season', label: 'Season', defaultRequired: true, lockedRequired: false },
    { key: 'activityName', label: 'Crop / Intercrop Activity', defaultRequired: true, lockedRequired: false },
    { key: 'remark', label: 'Remark', defaultRequired: false, lockedRequired: false },
  ],
  [`cra:${ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY}`]: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'uniqueId', label: 'Unique ID', defaultRequired: true, lockedRequired: true, lockReason: 'Beneficiary key' },
    { key: 'nameOfFarmer', label: 'Name of Farmer', defaultRequired: true, lockedRequired: true, lockReason: 'Farmer name' },
    { key: 'khasraNumber', label: 'Khasra / Survey Number', defaultRequired: false, lockedRequired: false },
    { key: 'totalRakbaHa', label: 'Total Rakba (ha)', defaultRequired: false, lockedRequired: false },
    { key: 'year', label: 'Year', defaultRequired: true, lockedRequired: false },
    { key: 'reportingPeriod', label: 'Reporting Period', defaultRequired: true, lockedRequired: false },
    { key: 'cropsSelected', label: 'Crop Name(s)', defaultRequired: true, lockedRequired: false },
    { key: 'organicFertilizers', label: 'Organic Fertilizers (Tab 1)', defaultRequired: false, lockedRequired: false },
    { key: 'organicFormulations', label: 'Organic Formulations (Tab 2)', defaultRequired: false, lockedRequired: false },
    { key: 'remark', label: 'Remark', defaultRequired: false, lockedRequired: false },
  ],
  trainings: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'activityType', label: 'Activity / Training Type', defaultRequired: true, lockedRequired: false },
    { key: 'topic', label: 'Training Topic', defaultRequired: true, lockedRequired: false },
    { key: 'date', label: 'Date', defaultRequired: true, lockedRequired: false },
    { key: 'venue', label: 'Venue', defaultRequired: false, lockedRequired: false },
    { key: 'trainerName', label: 'Trainer Name', defaultRequired: false, lockedRequired: false },
    { key: 'totalParticipants', label: 'Total Participants', defaultRequired: false, lockedRequired: false },
    { key: 'outcome', label: 'Outcome / Summary', defaultRequired: false, lockedRequired: false },
  ],
  nutrition: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'nameOfFarmer', label: 'Beneficiary / Farmer Name', defaultRequired: true, lockedRequired: true, lockReason: 'Beneficiary name' },
    { key: 'year', label: 'Year', defaultRequired: true, lockedRequired: false },
    { key: 'season', label: 'Season', defaultRequired: true, lockedRequired: false },
    { key: 'activityName', label: 'Intervention / Activity', defaultRequired: true, lockedRequired: false },
    { key: 'areaHa', label: 'Area (Ha)', defaultRequired: false, lockedRequired: false },
    { key: 'remark', label: 'Remark', defaultRequired: false, lockedRequired: false },
  ],
  convergence: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'nameOfBeneficiary', label: 'Beneficiary Name', defaultRequired: true, lockedRequired: true, lockReason: 'Beneficiary name' },
    { key: 'nameOfDepartment', label: 'Department Name', defaultRequired: true, lockedRequired: false },
    { key: 'scheme', label: 'Scheme Name', defaultRequired: true, lockedRequired: false },
    { key: 'activityName', label: 'Work / Activity Name', defaultRequired: true, lockedRequired: false },
    { key: 'estimatedAmount', label: 'Estimated Amount', defaultRequired: false, lockedRequired: false },
    { key: 'actualExpenses', label: 'Actual Expenses', defaultRequired: false, lockedRequired: false },
    { key: 'workStatus', label: 'Work Status', defaultRequired: false, lockedRequired: false },
  ],
  sprinkler: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'nameOfFarmer', label: 'Farmer Name', defaultRequired: true, lockedRequired: true, lockReason: 'Farmer name' },
    { key: 'uniqueId', label: 'Unique ID', defaultRequired: false, lockedRequired: false },
    { key: 'activity', label: 'Intervention Activity', defaultRequired: true, lockedRequired: false },
    { key: 'receiptNo', label: 'Receipt No.', defaultRequired: false, lockedRequired: false },
    { key: 'areaCoveredHac', label: 'Area Covered (Ha)', defaultRequired: false, lockedRequired: false },
    { key: 'contributionAmount', label: 'Contribution Amount (Rs)', defaultRequired: false, lockedRequired: false },
    { key: 'mobileNo', label: 'Mobile Number', defaultRequired: false, lockedRequired: false },
  ],
  cropDemo: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'nameOfFarmer', label: 'Farmer Name', defaultRequired: true, lockedRequired: true, lockReason: 'Farmer name' },
    { key: 'farmerIdSamagra', label: 'Farmer Unique / Samagra ID', defaultRequired: false, lockedRequired: false },
    { key: 'season', label: 'Season', defaultRequired: true, lockedRequired: false },
    { key: 'mainCrop', label: 'Main Crop', defaultRequired: true, lockedRequired: false },
    { key: 'demoCrop', label: 'Demo Crop', defaultRequired: true, lockedRequired: false },
    { key: 'demoAreaHa', label: 'Demo Area (Ha)', defaultRequired: false, lockedRequired: false },
    { key: 'mobileNo', label: 'Mobile Number', defaultRequired: false, lockedRequired: false },
  ],
  waterBudget: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'monthYear', label: 'Month / Year', defaultRequired: true, lockedRequired: false },
    { key: 'villageAreaHa', label: 'Village Area (Ha)', defaultRequired: true, lockedRequired: false },
    { key: 'rainfallMm', label: 'Rainfall (mm)', defaultRequired: true, lockedRequired: false },
    { key: 'status', label: 'Water Balance Status', defaultRequired: false, lockedRequired: false },
  ],
  netPlan: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'farmerName', label: 'Farmer Name', defaultRequired: true, lockedRequired: true, lockReason: 'Farmer name' },
    { key: 'uniqueId', label: 'Unique ID', defaultRequired: false, lockedRequired: false },
    { key: 'khasraNo', label: 'Khasra No.', defaultRequired: false, lockedRequired: false },
    { key: 'planDate', label: 'Plan Date', defaultRequired: false, lockedRequired: false },
    { key: 'totalAreaHa', label: 'Total Area (Ha)', defaultRequired: false, lockedRequired: false },
  ],
  rainfall: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'year', label: 'Year', defaultRequired: true, lockedRequired: false },
    { key: 'monthYear', label: 'Month / Year', defaultRequired: true, lockedRequired: false },
    { key: 'stationId', label: 'Station ID', defaultRequired: false, lockedRequired: false },
    { key: 'observerName', label: 'Observer Name', defaultRequired: false, lockedRequired: false },
    { key: 'observerMobile', label: 'Observer Mobile', defaultRequired: false, lockedRequired: false },
  ],
  dugwell: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'hydrologicalYear', label: 'Hydrological Year', defaultRequired: true, lockedRequired: false },
    { key: 'watershedName', label: 'Watershed Name', defaultRequired: false, lockedRequired: false },
    { key: 'observerName', label: 'Observer Name', defaultRequired: false, lockedRequired: false },
  ],
  cropCutting: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village scoping key' },
    { key: 'year', label: 'Year', defaultRequired: true, lockedRequired: false },
    { key: 'season', label: 'Season', defaultRequired: true, lockedRequired: false },
    { key: 'crop', label: 'Crop', defaultRequired: true, lockedRequired: false },
    { key: 'observerName', label: 'Observer Name', defaultRequired: false, lockedRequired: false },
  ],
  kharifCropSurvey: SURVEY_COMMON_FIELDS,
  rabiCropSurvey: [
    ...SURVEY_COMMON_FIELDS,
    { key: 'irrigationSystem', label: 'Irrigation System / Arrangement', defaultRequired: false, lockedRequired: false },
    { key: 'irrigationSupportedBy', label: 'Irrigation Supported By', defaultRequired: false, lockedRequired: false },
  ],
  zaidCropSurvey: [
    ...SURVEY_COMMON_FIELDS,
    { key: 'irrigationSystem', label: 'Irrigation System / Arrangement', defaultRequired: false, lockedRequired: false },
    { key: 'irrigationSupportedBy', label: 'Irrigation Supported By', defaultRequired: false, lockedRequired: false },
  ],
  financeGrants: [
    { key: 'grantCode', label: 'Grant Code', defaultRequired: true, lockedRequired: true, lockReason: 'Grant unique code' },
    { key: 'grantTitle', label: 'Grant Title', defaultRequired: true, lockedRequired: true, lockReason: 'Grant title key' },
    { key: 'donorName', label: 'Donor Name', defaultRequired: true, lockedRequired: false },
    { key: 'financialYear', label: 'Financial Year', defaultRequired: true, lockedRequired: false },
    { key: 'sanctionedAmount', label: 'Sanctioned Amount', defaultRequired: true, lockedRequired: false },
    { key: 'receivedAmount', label: 'Received Amount', defaultRequired: false, lockedRequired: false },
    { key: 'referenceNo', label: 'Reference / UTR No.', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financeMasters: [
    { key: 'code', label: 'Master Code', defaultRequired: true, lockedRequired: true, lockReason: 'Master code key' },
    { key: 'name', label: 'Head / Sub-Head / Activity Name', defaultRequired: true, lockedRequired: true, lockReason: 'Master name key' },
    { key: 'categoryType', label: 'Category Type', defaultRequired: false, lockedRequired: false },
    { key: 'unitOfMeasure', label: 'Unit of Measure', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financeCostCentres: [
    { key: 'code', label: 'Code', defaultRequired: true, lockedRequired: true, lockReason: 'Cost key code' },
    { key: 'name', label: 'Cost Category / Centre Name', defaultRequired: true, lockedRequired: true, lockReason: 'Cost entity name' },
    { key: 'description', label: 'Description', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financeBudgets: [
    { key: 'budgetCode', label: 'Budget Code', defaultRequired: true, lockedRequired: true, lockReason: 'Budget key code' },
    { key: 'budgetHead', label: 'Budget Head', defaultRequired: true, lockedRequired: true, lockReason: 'Budget head key' },
    { key: 'financialYear', label: 'Financial Year', defaultRequired: true, lockedRequired: false },
    { key: 'allocatedAmount', label: 'Allocated Amount', defaultRequired: true, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financeExpenses: [
    { key: 'voucherNo', label: 'Voucher Number', defaultRequired: true, lockedRequired: true, lockReason: 'Accounting voucher key' },
    { key: 'expenseDate', label: 'Expense Date', defaultRequired: true, lockedRequired: false },
    { key: 'financialYear', label: 'Financial Year', defaultRequired: true, lockedRequired: false },
    { key: 'budgetHead', label: 'Budget Head', defaultRequired: true, lockedRequired: false },
    { key: 'grossAmount', label: 'Gross Amount', defaultRequired: true, lockedRequired: false },
    { key: 'billInvoiceNo', label: 'Bill / Invoice No.', defaultRequired: false, lockedRequired: false },
    { key: 'description', label: 'Description / Narration', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financeBeneficiaryAccounts: [
    { key: 'beneficiaryUniqueId', label: 'Beneficiary Unique ID', defaultRequired: true, lockedRequired: true, lockReason: 'Beneficiary key' },
    { key: 'beneficiaryName', label: 'Beneficiary Name', defaultRequired: true, lockedRequired: true, lockReason: 'Payee name' },
    { key: 'accountNumber', label: 'Bank Account Number', defaultRequired: true, lockedRequired: true, lockReason: 'Bank account primary key' },
    { key: 'ifscCode', label: 'IFSC Code', defaultRequired: true, lockedRequired: false },
    { key: 'bankName', label: 'Bank Name', defaultRequired: false, lockedRequired: false },
    { key: 'panNumber', label: 'PAN Number', defaultRequired: false, lockedRequired: false },
    { key: 'mobileNo', label: 'Mobile Number', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financeVendorAccounts: [
    { key: 'uniqueId', label: 'Vendor Unique ID', defaultRequired: true, lockedRequired: true, lockReason: 'Vendor primary key' },
    { key: 'legalName', label: 'Vendor Legal Name', defaultRequired: true, lockedRequired: true, lockReason: 'Vendor legal name' },
    { key: 'vendorType', label: 'Vendor Type', defaultRequired: true, lockedRequired: false },
    { key: 'panNumber', label: 'PAN Number', defaultRequired: false, lockedRequired: false },
    { key: 'gstinUin', label: 'GSTIN / UIN', defaultRequired: false, lockedRequired: false },
    { key: 'mobileNo', label: 'Mobile Number', defaultRequired: false, lockedRequired: false },
    { key: 'emailId', label: 'Email ID', defaultRequired: false, lockedRequired: false },
    { key: 'bankAccountNumber', label: 'Bank Account Number', defaultRequired: false, lockedRequired: false },
    { key: 'ifscCode', label: 'IFSC Code', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financeWorkOrders: [
    { key: 'workOrderNo', label: 'Work Order Number', defaultRequired: true, lockedRequired: true, lockReason: 'Sequential order PK' },
    { key: 'costCategoryId', label: 'Cost Category', defaultRequired: true, lockedRequired: true, lockReason: 'Cost allocation integrity key' },
    { key: 'costCentreId', label: 'Cost Center', defaultRequired: true, lockedRequired: true, lockReason: 'Cost allocation integrity key' },
    { key: 'vendorId', label: 'Vendor / Contractor', defaultRequired: true, lockedRequired: true, lockReason: 'Vendor relational key' },
    { key: 'workTitle', label: 'Work Title', defaultRequired: true, lockedRequired: false },
    { key: 'siteReference', label: 'Site / Structure Reference', defaultRequired: false, lockedRequired: false },
    { key: 'linkedGodownId', label: 'Linked Godown', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  financePurchaseOrders: [
    { key: 'poNumber', label: 'Purchase Order Number', defaultRequired: true, lockedRequired: true, lockReason: 'Sequential PO PK' },
    { key: 'costCategoryId', label: 'Cost Category', defaultRequired: true, lockedRequired: true, lockReason: 'Cost allocation integrity key' },
    { key: 'costCentreId', label: 'Cost Center', defaultRequired: true, lockedRequired: true, lockReason: 'Cost allocation integrity key' },
    { key: 'vendorId', label: 'Supplier / Vendor', defaultRequired: true, lockedRequired: true, lockReason: 'Vendor relational key' },
    { key: 'deliveryGodownId', label: 'Delivery Godown', defaultRequired: true, lockedRequired: false },
    { key: 'expectedDeliveryDate', label: 'Expected Delivery Date', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  inventoryGodowns: [
    { key: 'code', label: 'Godown Code', defaultRequired: true, lockedRequired: true, lockReason: 'Godown unique code' },
    { key: 'name', label: 'Godown / Store Name', defaultRequired: true, lockedRequired: true, lockReason: 'Godown name' },
    { key: 'locationAddress', label: 'Location / Address', defaultRequired: false, lockedRequired: false },
    { key: 'storeInchargeName', label: 'Store Incharge Name', defaultRequired: false, lockedRequired: false },
    { key: 'storeInchargePhone', label: 'Store Incharge Phone', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  inventoryCatalog: [
    { key: 'itemCode', label: 'Item Code', defaultRequired: true, lockedRequired: true, lockReason: 'Inventory item code' },
    { key: 'itemName', label: 'Item / Asset Name', defaultRequired: true, lockedRequired: true, lockReason: 'Item primary name' },
    { key: 'unit', label: 'Unit of Measurement', defaultRequired: true, lockedRequired: false },
    { key: 'assetTagSerialNo', label: 'Asset Tag / Serial No.', defaultRequired: false, lockedRequired: false },
    { key: 'assignedCustodian', label: 'Assigned Custodian', defaultRequired: false, lockedRequired: false },
    { key: 'description', label: 'Description', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  inventoryTransfers: [
    { key: 'challanRefNo', label: 'Challan / Reference No.', defaultRequired: true, lockedRequired: true, lockReason: 'Transfer document key' },
    { key: 'fromGodownId', label: 'From Godown', defaultRequired: true, lockedRequired: true, lockReason: 'Source godown key' },
    { key: 'toGodownId', label: 'To Godown', defaultRequired: false, lockedRequired: false },
    { key: 'newCustodian', label: 'New Custodian', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  inventoryAllocations: [
    { key: 'allocationRefNo', label: 'Allocation Ref No.', defaultRequired: true, lockedRequired: true, lockReason: 'Allocation document key' },
    { key: 'godownId', label: 'Source Godown', defaultRequired: true, lockedRequired: true, lockReason: 'Godown stock key' },
    { key: 'recipientName', label: 'Recipient Name', defaultRequired: true, lockedRequired: false },
    { key: 'handoverBy', label: 'Handed Over By', defaultRequired: false, lockedRequired: false },
    { key: 'remarks', label: 'Remarks', defaultRequired: false, lockedRequired: false },
  ],
  tempForms: [
    { key: 'village', label: 'Village', defaultRequired: true, lockedRequired: true, lockReason: 'Village RBAC scoping key' },
    { key: 'stateName', label: 'State', defaultRequired: true, lockedRequired: true, lockReason: 'Geographic hierarchy key' },
    { key: 'districtName', label: 'District', defaultRequired: true, lockedRequired: true, lockReason: 'Geographic hierarchy key' },
    { key: 'blockName', label: 'Block', defaultRequired: false, lockedRequired: false },
  ],
};

export const COLUMN_CELL_TARGET_OPTIONS: readonly ColumnCellTargetOption[] = [
  { key: 'col:id', label: 'Column: Unique ID / Code', kind: 'column', selectorHint: 'Primary ID columns' },
  { key: 'col:name', label: 'Column: Name / Title', kind: 'column', selectorHint: 'Beneficiary / Entity name columns' },
  { key: 'col:geo', label: 'Column: Geo / Location', kind: 'column', selectorHint: 'State / District / Block / Village columns' },
  { key: 'col:amount', label: 'Column: Numeric / Amount / Area', kind: 'column', selectorHint: 'Monetary & Ha numeric columns' },
  { key: 'col:date', label: 'Column: Date / Financial Year', kind: 'column', selectorHint: 'Date & FY columns' },
  { key: 'col:status', label: 'Column: Status', kind: 'column', selectorHint: 'Status columns' },
  { key: 'col:actions', label: 'Column: Actions', kind: 'column', selectorHint: 'Edit / Delete / View actions column' },
  { key: 'cell:header', label: 'Cells: Table Header (th)', kind: 'cell', selectorHint: 'Table header cells' },
  { key: 'cell:body', label: 'Cells: Table Body (td)', kind: 'cell', selectorHint: 'Table body data cells' },
] as const;

export function getFormTargetByKey(formKey: string): FormTargetCatalogItem | undefined {
  return FORM_TARGET_CATALOG.find((item) => item.key === formKey);
}

export function getFieldsForFormKey(formKey: string): FormFieldCatalogItem[] {
  const registered = FORM_FIELD_CATALOG[formKey];
  if (registered && registered.length > 0) return registered;
  return COMMON_CORE_GEO_FIELDS;
}

export function isLockedRequiredField(formKey: string, fieldKey: string): boolean {
  const fields = getFieldsForFormKey(formKey);
  const match = fields.find((f) => f.key === fieldKey);
  if (match?.lockedRequired) return true;
  const hardLockedKeys = new Set([
    'id',
    'ownerUid',
    'organizationId',
    'projectId',
    'uniqueId',
    'familyUniqueId',
    'memberUniqueId',
    'khasraNumber',
    'workOrderNo',
    'poNumber',
  ]);
  return hardLockedKeys.has(fieldKey);
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function isValidHexColor(raw: unknown): boolean {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim());
}

export function sanitizeCssSizeSpec(
  raw: unknown,
  fallback: CssSizeSpec,
  limits: { minPx?: number; maxPx?: number; minRem?: number; maxRem?: number } = {}
): CssSizeSpec {
  const minPx = limits.minPx ?? 0;
  const maxPx = limits.maxPx ?? 72;
  const minRem = limits.minRem ?? 0;
  const maxRem = limits.maxRem ?? 5;

  if (!raw || typeof raw !== 'object') return { ...fallback };
  const candidate = raw as { value?: unknown; unit?: unknown };
  const unit: CssUnit = candidate.unit === 'rem' ? 'rem' : 'px';
  const num = Number(candidate.value);
  if (!Number.isFinite(num)) return { ...fallback };

  const min = unit === 'rem' ? minRem : minPx;
  const max = unit === 'rem' ? maxRem : maxPx;
  const clamped = Math.min(Math.max(num, min), max);
  const rounded = unit === 'rem' ? Math.round(clamped * 100) / 100 : Math.round(clamped);
  return { value: rounded, unit };
}

export function formatCssSize(spec: CssSizeSpec | undefined, fallback: CssSizeSpec): string {
  const active = spec || fallback;
  return `${active.value}${active.unit}`;
}

export function sanitizeTokenSet(
  raw: unknown,
  fallback: LayoutTypographyTokenSet
): LayoutTypographyTokenSet {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    fontHeading: sanitizeCssSizeSpec(src.fontHeading, fallback.fontHeading, { minPx: 12, maxPx: 42, minRem: 0.75, maxRem: 2.75 }),
    fontBody: sanitizeCssSizeSpec(src.fontBody, fallback.fontBody, { minPx: 10, maxPx: 24, minRem: 0.65, maxRem: 1.5 }),
    fontLabel: sanitizeCssSizeSpec(src.fontLabel, fallback.fontLabel, { minPx: 9, maxPx: 20, minRem: 0.55, maxRem: 1.25 }),
    fontTableCell: sanitizeCssSizeSpec(src.fontTableCell, fallback.fontTableCell, { minPx: 9, maxPx: 20, minRem: 0.55, maxRem: 1.25 }),
    paddingCard: sanitizeCssSizeSpec(src.paddingCard, fallback.paddingCard, { minPx: 4, maxPx: 48, minRem: 0.25, maxRem: 3 }),
    paddingInput: sanitizeCssSizeSpec(src.paddingInput, fallback.paddingInput, { minPx: 2, maxPx: 24, minRem: 0.12, maxRem: 1.5 }),
    paddingTableCell: sanitizeCssSizeSpec(src.paddingTableCell, fallback.paddingTableCell, { minPx: 2, maxPx: 24, minRem: 0.12, maxRem: 1.5 }),
    gapField: sanitizeCssSizeSpec(src.gapField, fallback.gapField, { minPx: 2, maxPx: 36, minRem: 0.12, maxRem: 2.25 }),
    gapGridRow: sanitizeCssSizeSpec(src.gapGridRow, fallback.gapGridRow, { minPx: 4, maxPx: 40, minRem: 0.25, maxRem: 2.5 }),
    gapSection: sanitizeCssSizeSpec(src.gapSection, fallback.gapSection, { minPx: 6, maxPx: 56, minRem: 0.35, maxRem: 3.5 }),
  };
}

export function sanitizePartialTokenSet(raw: unknown): PartialLayoutTypographyTokenSet {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const fullFallback = DEFAULT_PLATFORM_UI_CONFIG.layoutTypographyConfig.global;
  const out: PartialLayoutTypographyTokenSet = {};
  const keys = Object.keys(fullFallback) as Array<keyof LayoutTypographyTokenSet>;
  for (const key of keys) {
    if (src[key] !== undefined && src[key] !== null) {
      out[key] = sanitizeCssSizeSpec(src[key], fullFallback[key], {
        minPx: 2,
        maxPx: 56,
        minRem: 0.12,
        maxRem: 3.5,
      });
    }
  }
  return out;
}

export function sanitizeScopeKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.:-]/g, '')
    .slice(0, 140);
}

export function sanitizePlatformUiConfig(raw: unknown): PlatformUiConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawColors =
    src.colorsConfig && typeof src.colorsConfig === 'object'
      ? (src.colorsConfig as Record<string, unknown>)
      : {};

  const defColors = DEFAULT_PLATFORM_UI_CONFIG.colorsConfig;
  const rawSidebar = (rawColors.sidebar || {}) as Record<string, unknown>;
  const rawHeader = (rawColors.header || {}) as Record<string, unknown>;
  const rawField = (rawColors.field || {}) as Record<string, unknown>;

  const headerByForm: Record<string, Partial<HeaderColorsConfig>> = {};
  if (rawColors.headerByForm && typeof rawColors.headerByForm === 'object') {
    for (const [formKey, val] of Object.entries(rawColors.headerByForm as Record<string, unknown>)) {
      const cleanKey = sanitizeScopeKey(formKey);
      if (!cleanKey || !val || typeof val !== 'object') continue;
      const v = val as Record<string, unknown>;
      const entry: Partial<HeaderColorsConfig> = {};
      if (isValidHexColor(v.bg)) entry.bg = normalizeHexColor(v.bg, defColors.header.bg);
      if (isValidHexColor(v.text)) entry.text = normalizeHexColor(v.text, defColors.header.text);
      if (Object.keys(entry).length > 0) headerByForm[cleanKey] = entry;
    }
  }

  const sanitizeFieldColorMap = (
    input: unknown
  ): Record<string, Partial<FieldColorsConfig>> => {
    const out: Record<string, Partial<FieldColorsConfig>> = {};
    if (!input || typeof input !== 'object') return out;
    for (const [k, val] of Object.entries(input as Record<string, unknown>)) {
      const cleanKey = sanitizeScopeKey(k);
      if (!cleanKey || !val || typeof val !== 'object') continue;
      const v = val as Record<string, unknown>;
      const entry: Partial<FieldColorsConfig> = {};
      if (isValidHexColor(v.bg)) entry.bg = normalizeHexColor(v.bg, defColors.field.bg);
      if (isValidHexColor(v.text)) entry.text = normalizeHexColor(v.text, defColors.field.text);
      if (isValidHexColor(v.label)) entry.label = normalizeHexColor(v.label, defColors.field.label);
      if (isValidHexColor(v.border)) entry.border = normalizeHexColor(v.border, defColors.field.border);
      if (Object.keys(entry).length > 0) out[cleanKey] = entry;
    }
    return out;
  };

  const rawLayout =
    src.layoutTypographyConfig && typeof src.layoutTypographyConfig === 'object'
      ? (src.layoutTypographyConfig as Record<string, unknown>)
      : {};
  const scopeOverrides: Record<string, PartialLayoutTypographyTokenSet> = {};
  if (rawLayout.scopeOverrides && typeof rawLayout.scopeOverrides === 'object') {
    for (const [k, val] of Object.entries(rawLayout.scopeOverrides as Record<string, unknown>)) {
      const cleanKey = sanitizeScopeKey(k);
      if (!cleanKey) continue;
      const cleanPartial = sanitizePartialTokenSet(val);
      if (Object.keys(cleanPartial).length > 0) {
        scopeOverrides[cleanKey] = cleanPartial;
      }
    }
  }

  const formVisibilityConfig: Record<string, FormVisibilityRule> = {};
  if (src.formVisibilityConfig && typeof src.formVisibilityConfig === 'object') {
    for (const [formKey, val] of Object.entries(
      src.formVisibilityConfig as Record<string, unknown>
    )) {
      const cleanKey = sanitizeScopeKey(formKey);
      if (!cleanKey || !val || typeof val !== 'object') continue;
      const v = val as Record<string, unknown>;
      const hidden = Boolean(v.hidden);
      const disabled = Boolean(v.disabled);
      const disabledMessage =
        typeof v.disabledMessage === 'string' && v.disabledMessage.trim()
          ? v.disabledMessage.trim().slice(0, 240)
          : DEFAULT_DISABLED_FORM_MESSAGE;
      if (hidden || disabled || disabledMessage !== DEFAULT_DISABLED_FORM_MESSAGE) {
        formVisibilityConfig[cleanKey] = {
          hidden,
          disabled,
          disabledMessage,
        };
      }
    }
  }

  const fieldValidationConfig: Record<string, Record<string, FieldRequirementOverride>> = {};
  if (src.fieldValidationConfig && typeof src.fieldValidationConfig === 'object') {
    for (const [formKey, fieldMap] of Object.entries(
      src.fieldValidationConfig as Record<string, unknown>
    )) {
      const cleanFormKey = sanitizeScopeKey(formKey);
      if (!cleanFormKey || !fieldMap || typeof fieldMap !== 'object') continue;
      const cleanFieldMap: Record<string, FieldRequirementOverride> = {};
      for (const [fieldKey, rule] of Object.entries(fieldMap as Record<string, unknown>)) {
        const cleanFieldKey = sanitizeScopeKey(fieldKey);
        if (!cleanFieldKey) continue;
        if (rule === 'required') {
          cleanFieldMap[cleanFieldKey] = 'required';
        } else if (rule === 'optional' && !isLockedRequiredField(cleanFormKey, cleanFieldKey)) {
          cleanFieldMap[cleanFieldKey] = 'optional';
        }
      }
      if (Object.keys(cleanFieldMap).length > 0) {
        fieldValidationConfig[cleanFormKey] = cleanFieldMap;
      }
    }
  }

  return {
    id: 'default',
    version: Math.max(1, Number(src.version || 1) || 1),
    colorsConfig: {
      sidebar: {
        bg: normalizeHexColor(rawSidebar.bg, defColors.sidebar.bg),
        text: normalizeHexColor(rawSidebar.text, defColors.sidebar.text),
        activeBg: normalizeHexColor(rawSidebar.activeBg, defColors.sidebar.activeBg),
        activeText: normalizeHexColor(rawSidebar.activeText, defColors.sidebar.activeText),
      },
      header: {
        bg: normalizeHexColor(rawHeader.bg, defColors.header.bg),
        text: normalizeHexColor(rawHeader.text, defColors.header.text),
      },
      field: {
        bg: normalizeHexColor(rawField.bg, defColors.field.bg),
        text: normalizeHexColor(rawField.text, defColors.field.text),
        label: normalizeHexColor(rawField.label, defColors.field.label),
        border: normalizeHexColor(rawField.border, defColors.field.border),
      },
      headerByForm,
      fieldByForm: sanitizeFieldColorMap(rawColors.fieldByForm),
      fieldByTarget: sanitizeFieldColorMap(rawColors.fieldByTarget),
    },
    layoutTypographyConfig: {
      global: sanitizeTokenSet(rawLayout.global, DEFAULT_PLATFORM_UI_CONFIG.layoutTypographyConfig.global),
      scopeOverrides,
    },
    formVisibilityConfig,
    fieldValidationConfig,
    updatedByEmail: typeof src.updatedByEmail === 'string' ? src.updatedByEmail : '',
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : '',
  };
}
