/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  CustomForm,
  LocationDirectoryEntry,
  OrgOfficeLocationEntry,
  OrganizationOfficeRecord,
  OrganizationRecord,
  ProjectLocation,
  ProjectRecord,
} from '../types';
import type { AllDomainData } from '../utils/analytics';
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
import {
  FORM_FIELD_CATALOG,
  FORM_TARGET_CATALOG,
  getFieldsForFormKey,
  type PlatformUiConfig,
} from './uiControlCatalog';

export type FlowDirectionStage =
  | 'master_hierarchy'
  | 'core_entities'
  | 'operations_surveys'
  | 'finance_inventory'
  | 'custom_forms';

export interface CellFlowMapping {
  formFieldKey: string;
  formCellLabel: string;
  sourceOrigin: string;
  dbTable: string;
  dbColumn: string;
  propagatesTo: string;
  syncRule: 'Manual Input' | 'Auto-Fetch' | 'Auto-Calculated' | 'Auto-Generated PK' | 'Locked Scope';
  isRequired: boolean;
  isDynamicOverride: boolean;
  overrideNote?: string;
}

export interface TableRelationEdge {
  fromTable: string;
  fromCell: string;
  toTable: string;
  toCell: string;
  relationLabel: string;
  trigger: string;
}

export interface DataFlowFormEntry {
  formKey: string;
  label: string;
  shortLabel: string;
  categoryId: string;
  categoryLabel: string;
  stage: FlowDirectionStage;
  primaryTable: string;
  upstreamTables: string[];
  downstreamTables: string[];
  recordCount: number;
  isHiddenForUsers: boolean;
  isDisabledForUsers: boolean;
  disabledMessage: string;
  isCustomForm: boolean;
  summary: string;
  cellMappings: CellFlowMapping[];
  tableEdges: TableRelationEdge[];
}

export interface LiveChangeItem {
  id: string;
  timestamp: string;
  category: 'UI & Validation' | 'Custom Form' | 'Master Hierarchy' | 'Data Record' | 'Schema';
  title: string;
  detail: string;
  actor?: string;
}

export interface DataFlowAuditEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  summary: string;
  actorEmail: string;
  actorRole: string;
  village?: string | null;
  createdAt: string;
}

export interface DataFlowSnapshot {
  generatedAt: string;
  uiConfigVersion: number;
  uiConfigUpdatedAt: string;
  uiConfigUpdatedBy: string;
  forms: DataFlowFormEntry[];
  allEdges: TableRelationEdge[];
  liveChanges: LiveChangeItem[];
  totals: {
    totalForms: number;
    totalTables: number;
    totalCellMappings: number;
    totalTableEdges: number;
    totalRecords: number;
    customFormsCount: number;
    activeValidationOverrides: number;
  };
}

interface StaticFormFlowSpec {
  formKey: string;
  label?: string;
  shortLabel?: string;
  categoryId?: string;
  categoryLabel?: string;
  stage: FlowDirectionStage;
  primaryTable: string;
  upstreamTables: string[];
  downstreamTables: string[];
  summary: string;
  countKey?: keyof AllDomainData | 'organizations' | 'offices' | 'projects' | 'projectLocations' | 'locationDirectory' | 'orgOfficeLocations';
  cells: Array<Omit<CellFlowMapping, 'isRequired' | 'isDynamicOverride' | 'overrideNote'>>;
  edges: TableRelationEdge[];
}

const GEO_COMMON_CELLS = (
  targetTable: string,
  includeOfficeScope = false
): Array<Omit<CellFlowMapping, 'isRequired' | 'isDynamicOverride' | 'overrideNote'>> => {
  const base: Array<Omit<CellFlowMapping, 'isRequired' | 'isDynamicOverride' | 'overrideNote'>> = [
    {
      formFieldKey: 'organizationId',
      formCellLabel: 'Organization',
      sourceOrigin: 'organizations.id / name',
      dbTable: targetTable,
      dbColumn: 'organization_id, organization_name',
      propagatesTo: 'Tenant RBAC & Top Header Filter',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'projectId',
      formCellLabel: 'Project',
      sourceOrigin: 'portal_projects.id / name',
      dbTable: targetTable,
      dbColumn: 'project_id, project_name',
      propagatesTo: 'Project Scope, Dashboard BI & Exports',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'stateName',
      formCellLabel: 'State',
      sourceOrigin: includeOfficeScope
        ? 'portal_project_locations / org_office_location_directory.state_name'
        : 'portal_project_locations.state_name',
      dbTable: targetTable,
      dbColumn: 'state_name',
      propagatesTo: 'Geo Filter Cascade & State Reports',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'districtName',
      formCellLabel: 'District',
      sourceOrigin: includeOfficeScope
        ? 'portal_project_locations / org_office_location_directory.district_name'
        : 'portal_project_locations.district_name',
      dbTable: targetTable,
      dbColumn: 'district_name',
      propagatesTo: 'District Analytics & Exports',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'blockName',
      formCellLabel: 'Block',
      sourceOrigin: 'portal_project_locations.block_name',
      dbTable: targetTable,
      dbColumn: 'block_name',
      propagatesTo: 'Block Drilldown & Exports',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'village',
      formCellLabel: includeOfficeScope ? 'Village / Location Scope' : 'Village',
      sourceOrigin: includeOfficeScope
        ? 'portal_project_locations.village_name OR organization_offices.id'
        : 'portal_project_locations.village_name',
      dbTable: targetTable,
      dbColumn: includeOfficeScope ? 'village, location_scope_type, office_level, office_id' : 'village',
      propagatesTo: 'Village RBAC, Header Working Villages & Register',
      syncRule: 'Locked Scope',
    },
  ];
  return base;
};

const SURVEY_CELLS = (
  targetTable: string,
  seasonLabel: 'Kharif' | 'Rabi' | 'Zaid',
  withIrrigation: boolean
): Array<Omit<CellFlowMapping, 'isRequired' | 'isDynamicOverride' | 'overrideNote'>> => {
  const cells: Array<Omit<CellFlowMapping, 'isRequired' | 'isDynamicOverride' | 'overrideNote'>> = [
    ...GEO_COMMON_CELLS(targetTable),
    {
      formFieldKey: 'uniqueId',
      formCellLabel: 'Unique ID (Farmer / Member)',
      sourceOrigin: 'beneficiaries.unique_id',
      dbTable: targetTable,
      dbColumn: 'unique_id',
      propagatesTo: `${targetTable} Survey Ledger, Family Reporting`,
      syncRule: 'Manual Input',
    },
    {
      formFieldKey: 'farmerName',
      formCellLabel: 'Beneficiary / Farmer Name',
      sourceOrigin: 'beneficiaries.name',
      dbTable: targetTable,
      dbColumn: 'farmer_name',
      propagatesTo: 'Survey Table, BI Farmer Analytics & Exports',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'gender',
      formCellLabel: 'Gender / Father-Husband / Category / Aadhaar / Mobile',
      sourceOrigin: 'beneficiaries.gender, father_husband_name, category, aadhaar_no, mobile_no',
      dbTable: targetTable,
      dbColumn: 'gender, father_husband_name, category, aadhaar_no, mobile_no',
      propagatesTo: 'Demographic & Category Split Reports',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'khasraNumber',
      formCellLabel: 'Khasra / Survey Number',
      sourceOrigin: 'land_records.khasra_number (filtered by unique_id)',
      dbTable: targetTable,
      dbColumn: 'land_record_id, khasra_number',
      propagatesTo: 'Parcel-level Crop Area Tracking',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'soilType',
      formCellLabel: 'Land Ownership, Soil Type & Total Area (ha)',
      sourceOrigin: 'land_records.ownership_type, soil_types, total_land_holding_ha',
      dbTable: targetTable,
      dbColumn: 'land_ownership, soil_type, total_area_ha',
      propagatesTo: 'Baseline Area Ceiling Check',
      syncRule: 'Auto-Fetch',
    },
    {
      formFieldKey: 'totalAreaSownHa',
      formCellLabel: 'Total Area Sown & Area in Other Use (ha)',
      sourceOrigin: 'User Entry (validated <= total_area_ha)',
      dbTable: targetTable,
      dbColumn: 'total_area_sown_ha, other_use_types, total_area_in_other_use_ha',
      propagatesTo: 'Fallow Area Formula & Season BI Charts',
      syncRule: 'Manual Input',
    },
    {
      formFieldKey: 'fallowAreaHa',
      formCellLabel: 'Fallow Area (ha)',
      sourceOrigin: 'total_area_ha - (total_area_sown_ha + total_area_in_other_use_ha)',
      dbTable: targetTable,
      dbColumn: 'fallow_area_ha',
      propagatesTo: 'Watershed Fallow Utilization Analytics',
      syncRule: 'Auto-Calculated',
    },
    {
      formFieldKey: 'numberOfCropsSown',
      formCellLabel: 'Crop Entries & Economic Output',
      sourceOrigin: `${seasonLabel} Crop Repeater + Production / Gross Value / Cost`,
      dbTable: targetTable,
      dbColumn: 'number_of_crops_sown, crop_entries, crop_names_summary, total_production_quintal, net_income',
      propagatesTo: 'Crop Diversity & Income Dashboards',
      syncRule: 'Auto-Calculated',
    },
  ];
  if (withIrrigation) {
    cells.push({
      formFieldKey: 'irrigationSystem',
      formCellLabel: 'Irrigation Method & Source-wise Area (ha)',
      sourceOrigin: 'Sprinkler/Drip/Raingun/Flood + Dugwell/Tubewell/Pond/Dam',
      dbTable: targetTable,
      dbColumn: 'irrigation_system, irrigation_sources, total_irrigated_area_ha, source_wise_total_irrigated_area_ha',
      propagatesTo: 'Irrigation Coverage & Micro-Irrigation BI',
      syncRule: 'Auto-Calculated',
    });
  }
  return cells;
};

const STATIC_FLOW_SPECS: StaticFormFlowSpec[] = [
  {
    formKey: 'projects',
    label: 'Organizations, Projects & Geographic Hierarchy',
    shortLabel: 'Orgs & Projects',
    categoryId: 'master_governance',
    categoryLabel: 'Master & Governance',
    stage: 'master_hierarchy',
    primaryTable: 'organizations / organization_offices / portal_projects / portal_project_locations',
    upstreamTables: ['location_directory', 'org_office_location_directory', 'users'],
    downstreamTables: [
      'beneficiaries',
      'land_records',
      'finance_work_orders',
      'finance_purchase_orders',
      'cost_categories',
      'cost_centres',
      'inventory_godowns',
      'kharif_crop_surveys',
      'rabi_crop_surveys',
      'zaid_crop_surveys',
      'portal_custom_forms',
    ],
    summary:
      'Central master hierarchy defining Organizations, HQ District, Offices (State/District/Tehsil/Block/Project Office), Projects, and mapped Village/Location hierarchies that scope every form in the portal.',
    countKey: 'projects',
    cells: [
      {
        formFieldKey: 'name',
        formCellLabel: 'Organization Name & Code',
        sourceOrigin: 'User Entry + org_office_location_directory',
        dbTable: 'organizations',
        dbColumn: 'id, name, code, headquarters_district',
        propagatesTo: 'Top Header Org Switcher & All Records',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'officeName',
        formCellLabel: 'Organization Offices (State/District/Tehsil/Block/Project)',
        sourceOrigin: 'org_office_location_directory.state_name..city_town_name',
        dbTable: 'organization_offices',
        dbColumn: 'id, organization_id, office_level, office_name, state_name, district_name, block_name, address',
        propagatesTo: 'Finance WO/PO & Inventory Godown Office Selector',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'projectName',
        formCellLabel: 'Project Master & Linked Village Hierarchy',
        sourceOrigin: 'location_directory (Project Bulk Location Directory)',
        dbTable: 'portal_projects, portal_project_locations',
        dbColumn: 'id, organization_id, name, code, state_name, district_name, block_name, gram_panchayat, village_name',
        propagatesTo: 'Header Project/Cluster/Village Filters & Form Geo Dropdowns',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'org_office_location_directory',
        fromCell: 'state_name, district_name, city_town_name',
        toTable: 'organizations / organization_offices',
        toCell: 'headquarters_district, state_name, district_name',
        relationLabel: 'Powers Org & Office Location Creation',
        trigger: 'Select Location Directory entry',
      },
      {
        fromTable: 'location_directory',
        fromCell: 'state_name, district_name, block_name, gram_panchayat, village_name',
        toTable: 'portal_project_locations',
        toCell: 'state_name, district_name, block_name, gram_panchayat, village_name',
        relationLabel: 'Feeds Project Village Hierarchy',
        trigger: 'Project Location Assignment',
      },
      {
        fromTable: 'portal_projects',
        fromCell: 'id, name, organization_id',
        toTable: 'All Operational & Finance Tables',
        toCell: 'project_id, project_name, organization_id',
        relationLabel: 'Compulsory Project & Tenant Scoping',
        trigger: 'Record Create / Header Scope',
      },
    ],
  },
  {
    formKey: 'locationDirectory',
    label: 'Location Directory (Bulk & Org/Office)',
    shortLabel: 'Location Directory',
    categoryId: 'master_governance',
    categoryLabel: 'Master & Governance',
    stage: 'master_hierarchy',
    primaryTable: 'location_directory / org_office_location_directory',
    upstreamTables: ['users'],
    downstreamTables: ['organizations', 'organization_offices', 'portal_project_locations'],
    summary:
      'Two dedicated location masters: (1) Project Bulk Table Directory (`location_directory`) for project villages, and (2) Org & Office Directory (`org_office_location_directory`) for Organizations & Offices.',
    countKey: 'locationDirectory',
    cells: [
      {
        formFieldKey: 'stateName',
        formCellLabel: 'State / District / Tehsil / Block / GP / Village (Project Tab)',
        sourceOrigin: 'Bulk Table Entry / Excel Import',
        dbTable: 'location_directory',
        dbColumn: 'state_name, district_name, tehsil_name, block_name, cluster_name, gram_panchayat, village_name',
        propagatesTo: 'portal_project_locations (Project Setup Only)',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'cityTownName',
        formCellLabel: 'Org / Office Location Cells (Org & Office Tab)',
        sourceOrigin: 'Org/Office Directory Form',
        dbTable: 'org_office_location_directory',
        dbColumn: 'state_name, district_name, tehsil_name, block_name, city_town_name, pin_code',
        propagatesTo: 'organizations & organization_offices',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'location_directory',
        fromCell: 'village_name, gram_panchayat, block_name',
        toTable: 'portal_project_locations',
        toCell: 'village_name, gram_panchayat, block_name',
        relationLabel: 'Bulk Project Village Lookup',
        trigger: 'Project creation',
      },
      {
        fromTable: 'org_office_location_directory',
        fromCell: 'state_name, district_name, tehsil_name, city_town_name',
        toTable: 'organization_offices',
        toCell: 'state_name, district_name, tehsil_name, address',
        relationLabel: 'Office Address & HQ Auto-fill',
        trigger: 'Org or Office creation',
      },
    ],
  },
  {
    formKey: 'directory',
    label: 'Beneficiary Registry (Integrated Household/Family)',
    shortLabel: 'Beneficiary Registry',
    categoryId: 'master_governance',
    categoryLabel: 'Master & Governance',
    stage: 'core_entities',
    primaryTable: 'beneficiaries',
    upstreamTables: ['organizations', 'portal_projects', 'portal_project_locations'],
    downstreamTables: [
      'beneficiary_documents',
      'land_records',
      'kharif_crop_surveys',
      'rabi_crop_surveys',
      'zaid_crop_surveys',
      'cra_activities',
      'trainings_meetings',
      'sprinklers',
      'net_plans',
      'finance_beneficiary_accounts',
      'inventory_allocations',
    ],
    summary:
      'Integrated Household & Member registry storing all IDs, Aadhaar, Mobile, and PIN strictly as TEXT. Auto-generates Family Unique ID (F0001) and Member Unique IDs (F0001-01, F0001-02) with multi-member addition.',
    countKey: 'beneficiaries',
    cells: [
      ...GEO_COMMON_CELLS('beneficiaries'),
      {
        formFieldKey: 'familyUniqueId',
        formCellLabel: 'Family Unique ID',
        sourceOrigin: 'Auto-generated from State-Dist-Block-Village-F0001 (TEXT)',
        dbTable: 'beneficiaries',
        dbColumn: 'family_unique_id',
        propagatesTo: 'Family Drawer Count & Multi-Member Grouping',
        syncRule: 'Auto-Generated PK',
      },
      {
        formFieldKey: 'uniqueId',
        formCellLabel: 'Member / Beneficiary Unique ID',
        sourceOrigin: 'Auto-generated F0001-01 / F0001-02 (TEXT)',
        dbTable: 'beneficiaries',
        dbColumn: 'unique_id, member_unique_id',
        propagatesTo: 'Land Records, Surveys, CRA, Finance Beneficiary Acc, Inventory Allocations',
        syncRule: 'Auto-Generated PK',
      },
      {
        formFieldKey: 'name',
        formCellLabel: 'Member Name, Relation with Head & Is Head Flag',
        sourceOrigin: 'User Entry / + Add Family Member Modal',
        dbTable: 'beneficiaries',
        dbColumn: 'name, relation_with_head, is_head_of_family, is_primary_beneficiary',
        propagatesTo: 'Auto-fetch Farmer Name across all field forms',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'mobileNo',
        formCellLabel: 'Gender, Father/Husband, Category, Aadhaar & Mobile (TEXT)',
        sourceOrigin: 'User Entry (Strictly TEXT)',
        dbTable: 'beneficiaries',
        dbColumn: 'gender, father_husband_name, category, aadhaar_no, mobile_no, samagra_id, pin_code',
        propagatesTo: 'Auto-fetch Demographics into Crop Surveys & Finance Beneficiary Account',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, gender, father_husband_name, category, aadhaar_no, mobile_no',
        toTable: 'kharif_crop_surveys / rabi_crop_surveys / zaid_crop_surveys',
        toCell: 'unique_id, farmer_name, gender, father_husband_name, category, aadhaar_no, mobile_no',
        relationLabel: 'Auto-fetches Farmer Profile',
        trigger: 'Select Unique ID in Survey',
      },
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, father_husband_name, aadhaar_no, mobile_no',
        toTable: 'finance_beneficiary_accounts',
        toCell: 'beneficiary_unique_id, beneficiary_name, father_husband_name, aadhaar_no, mobile_no',
        relationLabel: 'Auto-fetches KYC for Bank Payout',
        trigger: 'Select Beneficiary in Finance',
      },
      {
        fromTable: 'beneficiaries',
        fromCell: 'id, unique_id, name, village',
        toTable: 'inventory_allocations',
        toCell: 'beneficiary_id, beneficiary_unique_id, recipient_name',
        relationLabel: 'Links Material / Asset Handover',
        trigger: 'Allocate Stock to Beneficiary',
      },
    ],
  },
  {
    formKey: 'landRecords',
    label: 'Land Records Detail',
    shortLabel: 'Land Records Detail',
    categoryId: 'master_governance',
    categoryLabel: 'Master & Governance',
    stage: 'core_entities',
    primaryTable: 'land_records',
    upstreamTables: ['organizations', 'portal_projects', 'beneficiaries'],
    downstreamTables: ['kharif_crop_surveys', 'rabi_crop_surveys', 'zaid_crop_surveys', 'net_plans'],
    summary:
      'Stores Khasra / Survey-level land parcels linked to each Beneficiary Unique ID with ownership type, soil types, total area (ha), seasonal sown/fallow area, and GPS coordinates.',
    countKey: 'landRecords',
    cells: [
      ...GEO_COMMON_CELLS('land_records'),
      {
        formFieldKey: 'uniqueId',
        formCellLabel: 'Beneficiary Unique ID & Farmer Name',
        sourceOrigin: 'beneficiaries.unique_id, name, gender, category',
        dbTable: 'land_records',
        dbColumn: 'unique_id, farmer_name, father_husband_name, gender, category',
        propagatesTo: 'Links Parcel to Household Member',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'khasraNumber',
        formCellLabel: 'Khasra / Survey Number',
        sourceOrigin: 'User Entry',
        dbTable: 'land_records',
        dbColumn: 'khasra_number, ownership_type, land_type, soil_types',
        propagatesTo: 'Auto-fetch Khasra Dropdown in Kharif/Rabi/Zaid Surveys & Net Plan',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'totalLandHoldingHa',
        formCellLabel: 'Total Area (ha) & Seasonal Breakup',
        sourceOrigin: 'User Entry',
        dbTable: 'land_records',
        dbColumn: 'total_land_holding_ha, cultivable_area_ha, net_sown_area_ha, irrigation_status',
        propagatesTo: 'Auto-fetch Total Area (ha) & Soil Type in Crop Surveys',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name',
        toTable: 'land_records',
        toCell: 'unique_id, farmer_name',
        relationLabel: 'Links Land Parcel to Farmer',
        trigger: 'Select Farmer Unique ID',
      },
      {
        fromTable: 'land_records',
        fromCell: 'id, khasra_number, ownership_type, soil_types, total_land_holding_ha',
        toTable: 'kharif_crop_surveys / rabi_crop_surveys / zaid_crop_surveys',
        toCell: 'land_record_id, khasra_number, land_ownership, soil_type, total_area_ha',
        relationLabel: 'Auto-fetches Khasra, Ownership, Soil & Ceiling Area',
        trigger: 'Select Khasra Number in Survey',
      },
    ],
  },
  {
    formKey: `cra:${CROP_ROTATION_FORM_KEY}`,
    label: CROP_ROTATION_FORM_LABEL,
    shortLabel: CROP_ROTATION_FORM_LABEL,
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: 'Climate-Resilient Agriculture',
    stage: 'operations_surveys',
    primaryTable: 'cra_activities',
    upstreamTables: ['portal_projects', 'beneficiaries', 'cost_categories', 'cost_centres'],
    downstreamTables: ['Dashboard BI', 'portal_audit_logs'],
    summary:
      'Captures seasonal Crop Rotation practices per farmer in `cra_activities` with structured JSONB practice details inside `form_data`.',
    countKey: 'activities',
    cells: [
      ...GEO_COMMON_CELLS('cra_activities'),
      {
        formFieldKey: 'uniqueId',
        formCellLabel: 'Unique ID & Farmer Name',
        sourceOrigin: 'beneficiaries.unique_id, name, father_husband_name, gender',
        dbTable: 'cra_activities',
        dbColumn: 'unique_id, name_of_farmer, father_husband_name, gender',
        propagatesTo: 'CRA Practice Register & BI Analytics',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'activityName',
        formCellLabel: 'Year, Season, Rotation Crops & Bio-Input Practices',
        sourceOrigin: 'User Entry',
        dbTable: 'cra_activities',
        dbColumn: 'year, season, theme, activity_name, unit1_value, form_data (jsonb)',
        propagatesTo: 'CRA Adoption Charts & Excel Exports',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, gender',
        toTable: 'cra_activities',
        toCell: 'unique_id, name_of_farmer, gender',
        relationLabel: 'Auto-fills Farmer Profile',
        trigger: 'Select Unique ID',
      },
    ],
  },
  {
    formKey: `cra:${SOIL_HEALTH_CARD_FORM_KEY}`,
    label: SOIL_HEALTH_CARD_FORM_LABEL,
    shortLabel: SOIL_HEALTH_CARD_FORM_LABEL,
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: 'Climate-Resilient Agriculture',
    stage: 'operations_surveys',
    primaryTable: 'cra_activities',
    upstreamTables: ['portal_projects', 'beneficiaries'],
    downstreamTables: ['Dashboard BI', 'portal_audit_logs'],
    summary:
      'Tracks Soil Health Card lab status, pH, EC, Organic Carbon, NPK, Sulphur & Micronutrient recommendations inside `cra_activities.form_data`.',
    countKey: 'activities',
    cells: [
      ...GEO_COMMON_CELLS('cra_activities'),
      {
        formFieldKey: 'uniqueId',
        formCellLabel: 'Unique ID & Farmer Name',
        sourceOrigin: 'beneficiaries.unique_id, name',
        dbTable: 'cra_activities',
        dbColumn: 'unique_id, name_of_farmer',
        propagatesTo: 'SHC Lab Tracking Table',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'activityName',
        formCellLabel: 'Lab Reference, Status, Soil pH/EC/OC/NPK & Amendments',
        sourceOrigin: 'User Entry',
        dbTable: 'cra_activities',
        dbColumn: 'activity_name, year, season, form_data (jsonb), remark',
        propagatesTo: 'Soil Fertility Report & Recommendations',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name',
        toTable: 'cra_activities',
        toCell: 'unique_id, name_of_farmer',
        relationLabel: 'Links Soil Test to Farmer',
        trigger: 'Select Unique ID',
      },
    ],
  },
  {
    formKey: `cra:${MIXED_INTERCROPPING_FORM_KEY}`,
    label: MIXED_INTERCROPPING_FORM_LABEL,
    shortLabel: MIXED_INTERCROPPING_FORM_LABEL,
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: 'Climate-Resilient Agriculture',
    stage: 'operations_surveys',
    primaryTable: 'cra_activities',
    upstreamTables: ['portal_projects', 'beneficiaries'],
    downstreamTables: ['Dashboard BI', 'portal_audit_logs'],
    summary:
      'Records Mixed & Intercropping patterns, companion crops, and adoption sources per farmer in `cra_activities`.',
    countKey: 'activities',
    cells: [
      ...GEO_COMMON_CELLS('cra_activities'),
      {
        formFieldKey: 'uniqueId',
        formCellLabel: 'Unique ID & Farmer Name',
        sourceOrigin: 'beneficiaries.unique_id, name',
        dbTable: 'cra_activities',
        dbColumn: 'unique_id, name_of_farmer',
        propagatesTo: 'Mixed Cropping Summary',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'activityName',
        formCellLabel: 'Cropping Pattern, Crops & Area',
        sourceOrigin: 'User Entry',
        dbTable: 'cra_activities',
        dbColumn: 'activity_name, unit1_value, form_data (jsonb)',
        propagatesTo: 'CRA Dashboard & Exports',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name',
        toTable: 'cra_activities',
        toCell: 'unique_id, name_of_farmer',
        relationLabel: 'Auto-fills Farmer Profile',
        trigger: 'Select Unique ID',
      },
    ],
  },
  {
    formKey: `cra:${ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY}`,
    label: ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
    shortLabel: 'Organic Fertilizers & Formulations',
    categoryId: 'climate_resilient_agriculture',
    categoryLabel: 'Climate-Resilient Agriculture',
    stage: 'operations_surveys',
    primaryTable: 'cra_activities',
    upstreamTables: ['portal_projects', 'beneficiaries', 'land_records'],
    downstreamTables: ['Dashboard Summary', 'All Forms Table', 'Big Table Explorer', 'portal_audit_logs'],
    summary:
      'Two-tab CRA form tracking Tab 1 (Use of Organic Fertilizers) and Tab 2 (Use of Organic Formulations) with Monthly/Quarterly/Seasonally reporting, dynamic Kharif/Rabi/Zaid crop lists, and crop-wise Quintal/Liter quantities & covered area (ha) in `cra_activities`.',
    countKey: 'activities',
    cells: [
      ...GEO_COMMON_CELLS('cra_activities'),
      {
        formFieldKey: 'uniqueId',
        formCellLabel: 'Family ID, Member ID, Farmer Name, Gender, Aadhaar & Mobile',
        sourceOrigin: 'beneficiaries.family_unique_id, member_unique_id, unique_id, name, father_husband_name, gender, aadhaar_no, mobile_no',
        dbTable: 'cra_activities',
        dbColumn: 'unique_id, name_of_farmer, father_husband_name, gender, form_data (jsonb)',
        propagatesTo: 'CRA Register, Dashboard Summary & Big Table Explorer',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'khasraNumber',
        formCellLabel: 'Khasra / Survey Number & Total Rakba (ha) [Optional]',
        sourceOrigin: 'land_records.khasra_number, total_land_holding_ha',
        dbTable: 'cra_activities',
        dbColumn: 'form_data.khasraNumber, form_data.totalRakbaHa',
        propagatesTo: 'CRA Register & Explorer Exports',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'reportingPeriod',
        formCellLabel: 'Year, Reporting Period (Monthly/Quarterly/Seasonally) & Crop Name(s)',
        sourceOrigin: 'User Entry (Seasonal / Month / Quarter + Kharif/Rabi/Zaid Crop Lists)',
        dbTable: 'cra_activities',
        dbColumn: 'year, season, form_data.reportingPeriod, form_data.reportingPeriodDetail, form_data.cropsSelected',
        propagatesTo: 'Dashboard Monitoring & Custom Report Builder',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'organicFertilizers',
        formCellLabel: 'Tab 1 (Organic Fertilizers) & Tab 2 (Organic Formulations) Crop Usages',
        sourceOrigin: 'User Entry (Multi-select Inputs + Per-Crop Quintal/Liter & Covered Area ha)',
        dbTable: 'cra_activities',
        dbColumn: 'unit1_value, unit2_value, form_data.organicFertilizers, form_data.fertilizerCropUsages, form_data.organicFormulations, form_data.formulationCropUsages',
        propagatesTo: 'CRA Summary KPIs, All Forms Table & Big Table Explorer',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'family_unique_id, member_unique_id, name, aadhaar_no, mobile_no',
        toTable: 'cra_activities',
        toCell: 'unique_id, name_of_farmer, form_data',
        relationLabel: 'Auto-fills Farmer & Family Identity',
        trigger: 'Select Farmer / Beneficiary',
      },
      {
        fromTable: 'land_records',
        fromCell: 'khasra_number, total_land_holding_ha',
        toTable: 'cra_activities',
        toCell: 'form_data.khasraNumber, form_data.totalRakbaHa',
        relationLabel: 'Optional Khasra & Rakba Auto-Fetch',
        trigger: 'Select Khasra Dropdown',
      },
      {
        fromTable: 'cra_activities',
        fromCell: 'form_data (organic_fertilizers_formulations)',
        toTable: 'Big Table Explorer / Dashboard',
        toCell: 'cra_organic_fertilizers_formulations dataset',
        relationLabel: 'Feeds Field Monitoring & Custom Report Builder',
        trigger: 'Save Record',
      },
    ],
  },
  {
    formKey: 'trainings',
    label: 'Form 2: Trainings & Meetings',
    shortLabel: 'Trainings & Meetings',
    categoryId: 'trainings_capacity_building',
    categoryLabel: 'Trainings & Capacity Building',
    stage: 'operations_surveys',
    primaryTable: 'trainings_meetings',
    upstreamTables: ['portal_projects', 'beneficiaries', 'cost_categories', 'cost_centres'],
    downstreamTables: ['Dashboard BI', 'portal_audit_logs'],
    summary:
      'Logs group trainings/meetings with multi-participant roster (`participants` JSONB) linked to Beneficiary Unique IDs and optional Cost Category/Centre.',
    countKey: 'trainings',
    cells: [
      ...GEO_COMMON_CELLS('trainings_meetings'),
      {
        formFieldKey: 'topic',
        formCellLabel: 'Meeting ID, Theme, Activity & Date',
        sourceOrigin: 'User Entry',
        dbTable: 'trainings_meetings',
        dbColumn: 'meeting_id, theme, activity_name, date_of_training_meeting, year, agenda',
        propagatesTo: 'Capacity Building Analytics & Training Register',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'totalParticipants',
        formCellLabel: 'Participant Roster (Unique ID, Name, Gender, Mobile)',
        sourceOrigin: 'beneficiaries.* + Multi-Participant Picker',
        dbTable: 'trainings_meetings',
        dbColumn: 'unique_id, name_of_participant, participants (jsonb)',
        propagatesTo: 'Unique Participant Count & Gender Disaggregation BI',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, gender, mobile_no',
        toTable: 'trainings_meetings',
        toCell: 'unique_id, name_of_participant, participants',
        relationLabel: 'Populates Training Attendance Roster',
        trigger: 'Add Participant',
      },
    ],
  },
  {
    formKey: 'nutrition',
    label: 'Form 3: Health & Nutrition',
    shortLabel: 'Health & Nutrition',
    categoryId: 'healthcare_nutrition',
    categoryLabel: 'Healthcare & Nutrition',
    stage: 'operations_surveys',
    primaryTable: 'health_nutrition',
    upstreamTables: ['portal_projects', 'beneficiaries'],
    downstreamTables: ['Dashboard BI'],
    summary: 'Tracks nutrition gardens & community health interventions linked to beneficiaries.',
    countKey: 'nutritionLogs',
    cells: [
      ...GEO_COMMON_CELLS('health_nutrition'),
      {
        formFieldKey: 'nameOfFarmer',
        formCellLabel: 'Beneficiary Unique ID, Name & Intervention Area',
        sourceOrigin: 'beneficiaries.unique_id, name + User Entry',
        dbTable: 'health_nutrition',
        dbColumn: 'unique_id, name_of_farmer, year, season, activity_name, area_ha',
        propagatesTo: 'Health & Nutrition Coverage Metrics',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name',
        toTable: 'health_nutrition',
        toCell: 'unique_id, name_of_farmer',
        relationLabel: 'Links Nutrition Activity to Beneficiary',
        trigger: 'Select Beneficiary',
      },
    ],
  },
  {
    formKey: 'convergence',
    label: 'Form 4: Convergence',
    shortLabel: 'Convergence',
    categoryId: 'convergence_govt_schemes',
    categoryLabel: 'Convergence & Government Schemes',
    stage: 'operations_surveys',
    primaryTable: 'convergences',
    upstreamTables: ['portal_projects', 'beneficiaries', 'land_records'],
    downstreamTables: ['Dashboard BI'],
    summary:
      'Monitors government scheme convergence works (department, scheme, estimated vs actual expenses, structure dimensions, GPS & status).',
    countKey: 'convergences',
    cells: [
      ...GEO_COMMON_CELLS('convergences'),
      {
        formFieldKey: 'nameOfBeneficiary',
        formCellLabel: 'Beneficiary, Samagra ID & Khasra',
        sourceOrigin: 'beneficiaries.name, samagra_id + land_records.khasra_number',
        dbTable: 'convergences',
        dbColumn: 'name_of_beneficiary, samagra_id, khasra_no, area_planned_ha',
        propagatesTo: 'Scheme Convergence Ledger',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'estimatedAmount',
        formCellLabel: 'Department, Scheme, Dimensions, Estimate & Actuals',
        sourceOrigin: 'User Entry',
        dbTable: 'convergences',
        dbColumn: 'name_of_department, scheme, estimated_amount, actual_expenses, work_status',
        propagatesTo: 'Leveraged Govt Funds Dashboard',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'name, samagra_id',
        toTable: 'convergences',
        toCell: 'name_of_beneficiary, samagra_id',
        relationLabel: 'Auto-populates Scheme Beneficiary',
        trigger: 'Select Beneficiary',
      },
    ],
  },
  {
    formKey: 'sprinkler',
    label: 'Beneficiary Cash Contribution Register',
    shortLabel: 'Cash Contribution',
    categoryId: 'sustainable_agriculture',
    categoryLabel: 'Sustainable Agriculture',
    stage: 'operations_surveys',
    primaryTable: 'sprinklers',
    upstreamTables: ['portal_projects', 'beneficiaries'],
    downstreamTables: ['Dashboard BI'],
    summary: 'Tracks farmer cash contributions, receipt numbers, and micro-irrigation area covered.',
    countKey: 'sprinklers',
    cells: [
      ...GEO_COMMON_CELLS('sprinklers'),
      {
        formFieldKey: 'nameOfFarmer',
        formCellLabel: 'Farmer Unique ID, Name, Receipt & Contribution (Rs)',
        sourceOrigin: 'beneficiaries.unique_id, name, mobile_no + User Entry',
        dbTable: 'sprinklers',
        dbColumn: 'unique_id, name_of_farmer, receipt_no, contribution_amount, area_covered_hac',
        propagatesTo: 'Community Contribution & Irrigation Area Totals',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, mobile_no',
        toTable: 'sprinklers',
        toCell: 'unique_id, name_of_farmer, mobile_no',
        relationLabel: 'Links Receipt to Farmer',
        trigger: 'Select Farmer',
      },
    ],
  },
  {
    formKey: 'cropDemo',
    label: 'Form 8: Crop Demo Sheet',
    shortLabel: 'Crop Demo Sheet',
    categoryId: 'sustainable_agriculture',
    categoryLabel: 'Sustainable Agriculture',
    stage: 'operations_surveys',
    primaryTable: 'crop_demo_records',
    upstreamTables: ['portal_projects', 'beneficiaries'],
    downstreamTables: ['Dashboard BI'],
    summary:
      'Detailed plot-level Crop Demonstration metrics covering PoP inputs, bio-inputs, expenditures, production yield, and net profit.',
    countKey: 'cropDemoRecords',
    cells: [
      ...GEO_COMMON_CELLS('crop_demo_records'),
      {
        formFieldKey: 'nameOfFarmer',
        formCellLabel: 'Farmer, Main/Demo Crop, PoP Inputs, Expenses & Net Profit',
        sourceOrigin: 'beneficiaries.name, samagra_id + Auto-summed Expenses',
        dbTable: 'crop_demo_records',
        dbColumn: 'farmer_id_samagra, name_of_farmer, main_crop, demo_crop, demo_area_ha, total_exp, sell_value, net_profit',
        propagatesTo: 'Crop Economics & Yield Gain BI Charts',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'name, samagra_id, mobile_no',
        toTable: 'crop_demo_records',
        toCell: 'name_of_farmer, farmer_id_samagra, mobile_no',
        relationLabel: 'Populates Demo Plot Farmer',
        trigger: 'Select Farmer',
      },
    ],
  },
  {
    formKey: 'waterBudget',
    label: 'Form 9: Water Budget',
    shortLabel: 'Water Budget',
    categoryId: 'watershed_development',
    categoryLabel: 'Watershed Development',
    stage: 'operations_surveys',
    primaryTable: 'water_budgets',
    upstreamTables: ['portal_projects', 'rainfall_logs'],
    downstreamTables: ['Dashboard BI'],
    summary:
      'Village-level hydrological balance computing rainfall inflow, structure storage, drinking/ET losses, Kharif & Rabi water indices, and Final Water Balance status.',
    countKey: 'waterBudgets',
    cells: [
      ...GEO_COMMON_CELLS('water_budgets'),
      {
        formFieldKey: 'rainfallMm',
        formCellLabel: 'Village Area, Rainfall (mm) & Calculated Water Balance',
        sourceOrigin: 'User Entry + Hydrological Balance Formula',
        dbTable: 'water_budgets',
        dbColumn: 'village_area_ha, rainfall_mm, total_available_water, water_left_for_crops, final_water_balance, status',
        propagatesTo: 'Watershed Deficit/Safe Status Dashboard',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [
      {
        fromTable: 'rainfall_logs',
        fromCell: 'village, total_monthly_rainfall_mm',
        toTable: 'water_budgets',
        toCell: 'village, rainfall_mm',
        relationLabel: 'Informs Village Rainfall Input',
        trigger: 'Village Water Budgeting',
      },
    ],
  },
  {
    formKey: 'netPlan',
    label: 'Form 10: भूमि नियोजन पत्रिका (Net Plan)',
    shortLabel: 'Net Plan',
    categoryId: 'watershed_development',
    categoryLabel: 'Watershed Development',
    stage: 'operations_surveys',
    primaryTable: 'net_plans',
    upstreamTables: ['portal_projects', 'beneficiaries', 'land_records'],
    downstreamTables: ['Dashboard BI'],
    summary: 'Parcel-level watershed & land treatment planning linked to farmer Khasra and area.',
    countKey: 'netPlans',
    cells: [
      ...GEO_COMMON_CELLS('net_plans'),
      {
        formFieldKey: 'farmerName',
        formCellLabel: 'Farmer Unique ID, Khasra, Irrigated/Unirrigated Area & Treatments',
        sourceOrigin: 'beneficiaries + land_records + net_plan_data (jsonb)',
        dbTable: 'net_plans',
        dbColumn: 'unique_id, farmer_name, khasra_no, total_area_ha, irrigated_land_ha, net_plan_data',
        propagatesTo: 'Watershed Treatment Plan Register',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'land_records',
        fromCell: 'unique_id, khasra_number, total_land_holding_ha',
        toTable: 'net_plans',
        toCell: 'unique_id, khasra_no, total_area_ha',
        relationLabel: 'Pre-fills Parcel Net Planning',
        trigger: 'Select Khasra / Farmer',
      },
    ],
  },
  {
    formKey: 'rainfall',
    label: 'Form 11: Daily Rainfall Log',
    shortLabel: 'Daily Rainfall Log',
    categoryId: 'watershed_development',
    categoryLabel: 'Watershed Development',
    stage: 'operations_surveys',
    primaryTable: 'rainfall_logs',
    upstreamTables: ['portal_projects'],
    downstreamTables: ['water_budgets', 'Dashboard BI'],
    summary: 'Station-wise 31-day daily rainfall matrix auto-computing monthly total, rainy days, dry days, and 24-hr peak.',
    countKey: 'rainfallLogs',
    cells: [
      ...GEO_COMMON_CELLS('rainfall_logs'),
      {
        formFieldKey: 'monthYear',
        formCellLabel: 'Station, Daily Grid -> Monthly Totals & Rainy Days',
        sourceOrigin: 'Daily Matrix Sum Formula',
        dbTable: 'rainfall_logs',
        dbColumn: 'station_id, year, month_year, total_monthly_rainfall_mm, total_rainy_days, rainfall_data (jsonb)',
        propagatesTo: 'Water Budget & Monsoon Analytics',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [],
  },
  {
    formKey: 'dugwell',
    label: 'Form 12: Dugwell Water Level',
    shortLabel: 'Dugwell Water Level',
    categoryId: 'watershed_development',
    categoryLabel: 'Watershed Development',
    stage: 'operations_surveys',
    primaryTable: 'dugwell_logs',
    upstreamTables: ['portal_projects'],
    downstreamTables: ['Dashboard BI'],
    summary: 'Pre/post-monsoon groundwater table monitoring calculating seasonal water level rise (m BGL).',
    countKey: 'dugwellLogs',
    cells: [
      ...GEO_COMMON_CELLS('dugwell_logs'),
      {
        formFieldKey: 'hydrologicalYear',
        formCellLabel: 'Well Grid -> Pre/Post-Monsoon Averages & Net Rise',
        sourceOrigin: 'Well Table Mean Calculation',
        dbTable: 'dugwell_logs',
        dbColumn: 'hydrological_year, pre_monsoon_avg_bgl_m, post_monsoon_avg_bgl_m, net_seasonal_rise_m, dugwell_data',
        propagatesTo: 'Groundwater Recharge Impact BI',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [],
  },
  {
    formKey: 'cropCutting',
    label: 'Form 13: Crop Cutting Data',
    shortLabel: 'Crop Cutting Data',
    categoryId: 'sustainable_agriculture',
    categoryLabel: 'Sustainable Agriculture',
    stage: 'operations_surveys',
    primaryTable: 'crop_cutting_logs',
    upstreamTables: ['portal_projects'],
    downstreamTables: ['Dashboard BI'],
    summary: 'Compares Demo vs Control plot crop-cutting yield (kg/ha) and computes Productivity Gain %.',
    countKey: 'cropCuttingLogs',
    cells: [
      ...GEO_COMMON_CELLS('crop_cutting_logs'),
      {
        formFieldKey: 'crop',
        formCellLabel: 'Demo vs Control Yield & Productivity Gain %',
        sourceOrigin: 'Row-wise Plot Weight Formula',
        dbTable: 'crop_cutting_logs',
        dbColumn: 'year, season, crop, avg_demo_productivity_kg_ha, avg_control_productivity_kg_ha, productivity_gain_pct',
        propagatesTo: 'Yield Improvement Dashboard',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [],
  },
  {
    formKey: 'kharifCropSurvey',
    label: 'Kharif Crop & Area Survey',
    shortLabel: 'Kharif Crop Survey',
    categoryId: 'surveys',
    categoryLabel: 'Surveys',
    stage: 'operations_surveys',
    primaryTable: 'kharif_crop_surveys',
    upstreamTables: ['organizations', 'portal_projects', 'beneficiaries', 'land_records'],
    downstreamTables: ['Dashboard BI', 'portal_audit_logs'],
    summary:
      'Auto-fetches farmer KYC from `beneficiaries` and Khasra/Soil/Total Area from `land_records`, validates Sown + Other Use <= Total Area, and auto-computes Fallow Area & Net Income.',
    countKey: 'kharifCropSurveys',
    cells: SURVEY_CELLS('kharif_crop_surveys', 'Kharif', false),
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, gender, category, aadhaar_no, mobile_no',
        toTable: 'kharif_crop_surveys',
        toCell: 'unique_id, farmer_name, gender, category, aadhaar_no, mobile_no',
        relationLabel: 'Auto-fetches Farmer KYC',
        trigger: 'Select Unique ID',
      },
      {
        fromTable: 'land_records',
        fromCell: 'khasra_number, ownership_type, soil_types, total_land_holding_ha',
        toTable: 'kharif_crop_surveys',
        toCell: 'khasra_number, land_ownership, soil_type, total_area_ha',
        relationLabel: 'Auto-fetches Land Parcel & Area Limit',
        trigger: 'Select Khasra Number',
      },
    ],
  },
  {
    formKey: 'rabiCropSurvey',
    label: 'Rabi Crop & Area Survey',
    shortLabel: 'Rabi Crop Survey',
    categoryId: 'surveys',
    categoryLabel: 'Surveys',
    stage: 'operations_surveys',
    primaryTable: 'rabi_crop_surveys',
    upstreamTables: ['organizations', 'portal_projects', 'beneficiaries', 'land_records'],
    downstreamTables: ['Dashboard BI', 'portal_audit_logs'],
    summary:
      'Rabi seasonal parcel survey combining Beneficiary KYC, Land Record auto-fetch, Fallow balance calculation, and Method/Source-wise Irrigated Area validation.',
    countKey: 'rabiCropSurveys',
    cells: SURVEY_CELLS('rabi_crop_surveys', 'Rabi', true),
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, gender, category, aadhaar_no, mobile_no',
        toTable: 'rabi_crop_surveys',
        toCell: 'unique_id, farmer_name, gender, category, aadhaar_no, mobile_no',
        relationLabel: 'Auto-fetches Farmer KYC',
        trigger: 'Select Unique ID',
      },
      {
        fromTable: 'land_records',
        fromCell: 'khasra_number, ownership_type, soil_types, total_land_holding_ha',
        toTable: 'rabi_crop_surveys',
        toCell: 'khasra_number, land_ownership, soil_type, total_area_ha',
        relationLabel: 'Auto-fetches Land Parcel & Area Limit',
        trigger: 'Select Khasra Number',
      },
    ],
  },
  {
    formKey: 'zaidCropSurvey',
    label: 'Zaid Crop & Area Survey',
    shortLabel: 'Zaid Crop Survey',
    categoryId: 'surveys',
    categoryLabel: 'Surveys',
    stage: 'operations_surveys',
    primaryTable: 'zaid_crop_surveys',
    upstreamTables: ['organizations', 'portal_projects', 'beneficiaries', 'land_records'],
    downstreamTables: ['Dashboard BI', 'portal_audit_logs'],
    summary:
      'Summer (Zaid) survey auto-fetching Farmer & Land Record attributes, computing Fallow Area, Method-wise Irrigation Total, Source-wise Irrigation Total, and Crop Economics.',
    countKey: 'zaidCropSurveys',
    cells: SURVEY_CELLS('zaid_crop_surveys', 'Zaid', true),
    edges: [
      {
        fromTable: 'beneficiaries',
        fromCell: 'unique_id, name, gender, category, aadhaar_no, mobile_no',
        toTable: 'zaid_crop_surveys',
        toCell: 'unique_id, farmer_name, gender, category, aadhaar_no, mobile_no',
        relationLabel: 'Auto-fetches Farmer KYC',
        trigger: 'Select Unique ID',
      },
      {
        fromTable: 'land_records',
        fromCell: 'khasra_number, ownership_type, soil_types, total_land_holding_ha',
        toTable: 'zaid_crop_surveys',
        toCell: 'khasra_number, land_ownership, soil_type, total_area_ha',
        relationLabel: 'Auto-fetches Land Parcel & Area Limit',
        trigger: 'Select Khasra Number',
      },
    ],
  },
  {
    formKey: 'financeGrants',
    label: 'Finance: Grants & Fund Receipts',
    shortLabel: 'Grants & Receipts',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_grants',
    upstreamTables: ['organizations', 'portal_projects', 'cost_categories', 'cost_centres'],
    downstreamTables: ['finance_budgets', 'finance_expenses'],
    summary: 'Master grant & donor tranche receipts feeding downstream Budget allocations and Expense tracking.',
    cells: [
      ...GEO_COMMON_CELLS('finance_grants'),
      {
        formFieldKey: 'grantCode',
        formCellLabel: 'Grant Code & Title',
        sourceOrigin: 'User Entry',
        dbTable: 'finance_grants',
        dbColumn: 'id, grant_code, grant_title, donor_name, financial_year',
        propagatesTo: 'finance_budgets.linked_grant_id & finance_expenses.linked_grant_id',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'sanctionedAmount',
        formCellLabel: 'Sanctioned & Received Amounts + Cost Allocation',
        sourceOrigin: 'User Entry + cost_categories/cost_centres',
        dbTable: 'finance_grants',
        dbColumn: 'sanctioned_amount, received_amount, cost_category_id, cost_centre_id',
        propagatesTo: 'Grant Utilization Balance',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'finance_grants',
        fromCell: 'id, grant_title',
        toTable: 'finance_budgets',
        toCell: 'linked_grant_id, linked_grant_title',
        relationLabel: 'Links Budget Head to Funding Grant',
        trigger: 'Create Budget',
      },
    ],
  },
  {
    formKey: 'financeMasters',
    label: 'Finance: Budget Head, Sub-Head & Activity Master',
    shortLabel: 'Head & Activity Master',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_masters',
    upstreamTables: ['organizations', 'portal_projects'],
    downstreamTables: ['finance_budgets', 'finance_expenses'],
    summary: 'Hierarchical accounting heads (Budget Head -> Sub-Head -> Activity) used across Budgets and Expenses.',
    cells: [
      ...GEO_COMMON_CELLS('finance_masters'),
      {
        formFieldKey: 'code',
        formCellLabel: 'Master Code, Type & Parent Hierarchy',
        sourceOrigin: 'User Entry / Parent Master Lookup',
        dbTable: 'finance_masters',
        dbColumn: 'id, item_type, code, name, parent_head_id, parent_sub_head_id',
        propagatesTo: 'finance_budgets & finance_expenses Head Dropdowns',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'finance_masters',
        fromCell: 'name (budget_head, sub_head)',
        toTable: 'finance_budgets / finance_expenses',
        toCell: 'budget_head, sub_head',
        relationLabel: 'Populates Budget & Voucher Account Heads',
        trigger: 'Budget / Expense Selection',
      },
    ],
  },
  {
    formKey: 'financeCostCentres',
    label: 'Finance: Cost Categories & Centres',
    shortLabel: 'Cost Categories & Centres',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'cost_categories / cost_centres',
    upstreamTables: ['organizations', 'organization_offices', 'portal_projects'],
    downstreamTables: [
      'finance_work_orders',
      'finance_purchase_orders',
      'finance_expenses',
      'finance_budgets',
      'inventory_stock_entries',
      'inventory_transfers',
      'inventory_allocations',
    ],
    summary:
      'Tally-style Cost Category -> dependent Cost Centre hierarchy scoped by Organization, Project, and Office/Village context.',
    cells: [
      ...GEO_COMMON_CELLS('cost_categories', true),
      {
        formFieldKey: 'code',
        formCellLabel: 'Cost Category Code & Name',
        sourceOrigin: 'User Entry',
        dbTable: 'cost_categories',
        dbColumn: 'id, code, name, allocation_scope',
        propagatesTo: 'cost_centres.cost_category_id & Finance/Inventory Forms',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'name',
        formCellLabel: 'Dependent Cost Centre (Filtered by Category)',
        sourceOrigin: 'cost_categories.id + portal_projects.id',
        dbTable: 'cost_centres',
        dbColumn: 'id, cost_category_id, cost_category_name, code, name, linked_project_id',
        propagatesTo: 'PO, WO, Expenses & Stock Movements (cost_centre_id)',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'cost_categories',
        fromCell: 'id, name',
        toTable: 'cost_centres',
        toCell: 'cost_category_id, cost_category_name',
        relationLabel: '1-to-Many Cost Category -> Centre Cascade',
        trigger: 'Select Cost Category',
      },
      {
        fromTable: 'cost_centres',
        fromCell: 'id, name, cost_category_id, cost_category_name',
        toTable: 'finance_work_orders / finance_purchase_orders / inventory_stock_entries',
        toCell: 'cost_centre_id, cost_centre_name, cost_category_id, cost_category_name',
        relationLabel: 'Compulsory Cost Tagging on Orders & Stock',
        trigger: 'Order / Stock Save',
      },
    ],
  },
  {
    formKey: 'financeBudgets',
    label: 'Finance: Budget Master',
    shortLabel: 'Budget Master',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_budgets',
    upstreamTables: ['finance_grants', 'finance_masters', 'cost_categories', 'cost_centres'],
    downstreamTables: ['finance_expenses'],
    summary: 'FY budget ceilings by Head & Grant with quarterly splits; checked during Expense Entry.',
    cells: [
      ...GEO_COMMON_CELLS('finance_budgets'),
      {
        formFieldKey: 'budgetCode',
        formCellLabel: 'Budget Code, Head & Linked Grant',
        sourceOrigin: 'finance_masters + finance_grants',
        dbTable: 'finance_budgets',
        dbColumn: 'id, budget_code, budget_head, sub_head, linked_grant_id, allocated_amount, q1..q4_allocation',
        propagatesTo: 'finance_expenses.linked_budget_id & Remaining Budget Check',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'finance_budgets',
        fromCell: 'id, budget_head, linked_grant_id, allocated_amount',
        toTable: 'finance_expenses',
        toCell: 'linked_budget_id, budget_head, linked_grant_id',
        relationLabel: 'Tracks Spend Against Approved Budget Line',
        trigger: 'Select Budget in Expense',
      },
    ],
  },
  {
    formKey: 'financeExpenses',
    label: 'Finance: Expense Entry',
    shortLabel: 'Expense Entry',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_expenses',
    upstreamTables: [
      'finance_budgets',
      'finance_grants',
      'finance_beneficiary_accounts',
      'finance_vendor_accounts',
      'cost_categories',
      'cost_centres',
    ],
    downstreamTables: ['Finance Utilisation Ledger', 'portal_audit_logs'],
    summary:
      'Voucher payment entries deducting TDS, computing Net Payable, and auto-fetching Bank/PAN/GSTIN from Beneficiary or Vendor Account tables.',
    cells: [
      ...GEO_COMMON_CELLS('finance_expenses'),
      {
        formFieldKey: 'voucherNo',
        formCellLabel: 'Voucher No., Date, Budget Line & Linked Grant',
        sourceOrigin: 'finance_budgets -> finance_grants',
        dbTable: 'finance_expenses',
        dbColumn: 'voucher_no, expense_date, linked_budget_id, budget_head, linked_grant_id',
        propagatesTo: 'Budget vs Actuals Report',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'grossAmount',
        formCellLabel: 'Payee Account (Vendor / Beneficiary) & Net Amount',
        sourceOrigin: 'finance_vendor_accounts / finance_beneficiary_accounts + (Gross - TDS)',
        dbTable: 'finance_expenses',
        dbColumn: 'payee_type, payee_account_id, payee_details (jsonb), gross_amount, tds_deduction, net_amount',
        propagatesTo: 'Payee Payment History & Accounting Export',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [
      {
        fromTable: 'finance_vendor_accounts / finance_beneficiary_accounts',
        fromCell: 'id, bank_account_number, ifsc_code, pan_number',
        toTable: 'finance_expenses',
        toCell: 'payee_account_id, payee_unique_id, payee_details',
        relationLabel: 'Auto-fetches Payee Bank & Tax Details',
        trigger: 'Select Payee in Voucher',
      },
    ],
  },
  {
    formKey: 'financeBeneficiaryAccounts',
    label: 'Finance: Beneficiary Account',
    shortLabel: 'Beneficiary Account',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_beneficiary_accounts',
    upstreamTables: ['beneficiaries'],
    downstreamTables: ['finance_expenses'],
    summary: 'Stores Farmer PAN, Bank Account Number, IFSC (as TEXT) synced from Beneficiary Registry KYC.',
    cells: [
      ...GEO_COMMON_CELLS('finance_beneficiary_accounts'),
      {
        formFieldKey: 'beneficiaryUniqueId',
        formCellLabel: 'Beneficiary Unique ID & Auto-Fetched KYC',
        sourceOrigin: 'beneficiaries.unique_id, name, father_husband_name, aadhaar_no, mobile_no',
        dbTable: 'finance_beneficiary_accounts',
        dbColumn: 'beneficiary_id, beneficiary_unique_id, beneficiary_name, aadhaar_no, mobile_no',
        propagatesTo: 'finance_expenses Payee Lookup',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'accountNumber',
        formCellLabel: 'PAN, Bank Name, Branch, IFSC & Account No. (TEXT)',
        sourceOrigin: 'User Entry (Strictly TEXT)',
        dbTable: 'finance_beneficiary_accounts',
        dbColumn: 'pan_number, bank_name, branch_name, ifsc_code, account_number',
        propagatesTo: 'DBT / Direct Beneficiary Payment Vouchers',
        syncRule: 'Manual Input',
      },
    ],
    edges: [],
  },
  {
    formKey: 'financeVendorAccounts',
    label: 'Finance: Vendor Accounts',
    shortLabel: 'Vendor Accounts',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_vendor_accounts',
    upstreamTables: ['organizations', 'portal_projects'],
    downstreamTables: [
      'finance_work_orders',
      'finance_purchase_orders',
      'finance_expenses',
      'inventory_stock_entries',
    ],
    summary:
      'Vendor & Contractor Master storing Legal Name, GSTIN, PAN, Mobile, TDS %, MSME & Bank Account strictly as TEXT.',
    cells: [
      ...GEO_COMMON_CELLS('finance_vendor_accounts'),
      {
        formFieldKey: 'uniqueId',
        formCellLabel: 'Vendor Unique ID & Legal/Trade Name',
        sourceOrigin: 'User Entry / Auto-Code (TEXT)',
        dbTable: 'finance_vendor_accounts',
        dbColumn: 'id, unique_id, vendor_type, legal_name, trade_name',
        propagatesTo: 'WO Book, PO Book, Expenses & Stock Inward',
        syncRule: 'Auto-Generated PK',
      },
      {
        formFieldKey: 'gstinUin',
        formCellLabel: 'GSTIN, PAN, Mobile, TDS & Bank Account (TEXT)',
        sourceOrigin: 'User Entry (Strictly TEXT)',
        dbTable: 'finance_vendor_accounts',
        dbColumn: 'gstin_uin, pan_number, mobile_no, tds_section_rate, bank_account_number, ifsc_code',
        propagatesTo: 'Auto-fills read-only Vendor KYC in PO & WO Books',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'finance_vendor_accounts',
        fromCell: 'id, legal_name, gstin_uin, pan_number, mobile_no',
        toTable: 'finance_work_orders / finance_purchase_orders',
        toCell: 'vendor_id, vendor_name, vendor_gstin, vendor_pan, vendor_mobile',
        relationLabel: 'Auto-fetches Read-Only Vendor Details',
        trigger: 'Select Vendor / Contractor',
      },
    ],
  },
  {
    formKey: 'financeWorkOrders',
    label: 'Finance: Work Order Book',
    shortLabel: 'Work Order Book',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_work_orders',
    upstreamTables: [
      'organizations',
      'organization_offices',
      'portal_projects',
      'portal_project_locations',
      'cost_categories',
      'cost_centres',
      'finance_vendor_accounts',
      'inventory_godowns',
    ],
    downstreamTables: ['inventory_stock_entries', 'Stock Movement Ledger', 'portal_audit_logs'],
    summary:
      'Auto-generates sequential `WO/YYYY-YY/0001`, supports Project Village or Office Level scope, auto-fetches Contractor KYC, computes GST/Retention/TDS/Remaining Balance, and links Godown issues.',
    cells: [
      ...GEO_COMMON_CELLS('finance_work_orders', true),
      {
        formFieldKey: 'workOrderNo',
        formCellLabel: 'Work Order Number & Financial Year',
        sourceOrigin: 'Auto-generated Sequential by FY (WO/YYYY-YY/0001)',
        dbTable: 'finance_work_orders',
        dbColumn: 'work_order_no, work_order_date, financial_year',
        propagatesTo: 'inventory_stock_entries.source_order_no & Register',
        syncRule: 'Auto-Generated PK',
      },
      {
        formFieldKey: 'costCategoryId',
        formCellLabel: 'Cost Category -> Cost Center',
        sourceOrigin: 'cost_categories.id -> cost_centres.id',
        dbTable: 'finance_work_orders',
        dbColumn: 'cost_category_id, cost_category_name, cost_centre_id, cost_centre_name',
        propagatesTo: 'Cost-Center Spend & Stock Tagging',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'vendorId',
        formCellLabel: 'Contractor Name, GSTIN, PAN & Mobile (Read-Only)',
        sourceOrigin: 'finance_vendor_accounts.legal_name, gstin_uin, pan_number, mobile_no',
        dbTable: 'finance_work_orders',
        dbColumn: 'vendor_id, vendor_name, vendor_gstin, vendor_pan, vendor_mobile',
        propagatesTo: 'WO Printable Document & Compliance Register',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'linkedGodownId',
        formCellLabel: 'Linked Godown (Filtered by Scope/Office)',
        sourceOrigin: 'inventory_godowns.id, name',
        dbTable: 'finance_work_orders',
        dbColumn: 'linked_godown_id, linked_godown_name',
        propagatesTo: 'inventory_stock_entries.godown_id (Material Issue)',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'workTitle',
        formCellLabel: 'Line Items -> Base, GST, Gross, Retention, TDS & Balance',
        sourceOrigin: 'SUM(line_items) - Retention - TDS - Billed Paid',
        dbTable: 'finance_work_orders',
        dbColumn: 'line_items (jsonb), sub_total_base_amount, total_gst_amount, gross_work_order_value, net_payable_ceiling, remaining_balance',
        propagatesTo: 'Financial Commitment Ceiling & WO Register',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [
      {
        fromTable: 'organization_offices / portal_project_locations',
        fromCell: 'office_level, office_id OR village',
        toTable: 'finance_work_orders',
        toCell: 'location_scope_type, office_level, office_id, village',
        relationLabel: 'Filters Eligible Godowns & Tags Scope',
        trigger: 'Select Location / Office Level',
      },
      {
        fromTable: 'inventory_godowns',
        fromCell: 'id, name',
        toTable: 'finance_work_orders',
        toCell: 'linked_godown_id, linked_godown_name',
        relationLabel: 'Links Site Material Issue Godown',
        trigger: 'Select Linked Godown',
      },
    ],
  },
  {
    formKey: 'financePurchaseOrders',
    label: 'Finance: Purchase Order Book',
    shortLabel: 'Purchase Order Book',
    categoryId: 'finance_grants_management',
    categoryLabel: 'Finance & Grants Management',
    stage: 'finance_inventory',
    primaryTable: 'finance_purchase_orders',
    upstreamTables: [
      'organizations',
      'organization_offices',
      'portal_projects',
      'portal_project_locations',
      'cost_categories',
      'cost_centres',
      'finance_vendor_accounts',
      'inventory_godowns',
      'inventory_items',
    ],
    downstreamTables: ['inventory_stock_entries', 'Inventory Ledger Reports', 'portal_audit_logs'],
    summary:
      'Auto-generates sequential `PO/YYYY-YY/0001`, supports Project Village or Office Level scope, auto-fetches Supplier KYC & Delivery Godown Incharge, calculates Tax/Freight/Grand Total, and tags stock inward entries.',
    cells: [
      ...GEO_COMMON_CELLS('finance_purchase_orders', true),
      {
        formFieldKey: 'poNumber',
        formCellLabel: 'Purchase Order No. & Financial Year',
        sourceOrigin: 'Auto-generated Sequential by FY (PO/YYYY-YY/0001)',
        dbTable: 'finance_purchase_orders',
        dbColumn: 'po_number, po_date, financial_year',
        propagatesTo: 'inventory_stock_entries.source_order_no & PO Register',
        syncRule: 'Auto-Generated PK',
      },
      {
        formFieldKey: 'costCategoryId',
        formCellLabel: 'Cost Category -> Cost Center',
        sourceOrigin: 'cost_categories.id -> cost_centres.id',
        dbTable: 'finance_purchase_orders',
        dbColumn: 'cost_category_id, cost_category_name, cost_centre_id, cost_centre_name',
        propagatesTo: 'Stock Inward Cost Allocation',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'vendorId',
        formCellLabel: 'Vendor Name, GSTIN, PAN & Mobile (Read-Only)',
        sourceOrigin: 'finance_vendor_accounts.legal_name, gstin_uin, pan_number, mobile_no',
        dbTable: 'finance_purchase_orders',
        dbColumn: 'vendor_id, vendor_name, vendor_gstin, vendor_pan, vendor_mobile',
        propagatesTo: 'inventory_stock_entries.vendor_id & PO Register',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'deliveryGodownId',
        formCellLabel: 'Delivery Godown, Address & Incharge (Auto-Fetch)',
        sourceOrigin: 'inventory_godowns.id, name, location_address, store_incharge_name',
        dbTable: 'finance_purchase_orders',
        dbColumn: 'delivery_godown_id, delivery_godown_name, godown_location_address, godown_incharge_name',
        propagatesTo: 'inventory_stock_entries.godown_id on Goods Receipt',
        syncRule: 'Auto-Fetch',
      },
      {
        formFieldKey: 'expectedDeliveryDate',
        formCellLabel: 'PO Line Items -> Taxable, GST, Freight, Grand Total & Balance',
        sourceOrigin: 'inventory_items + SUM(line_items) + Freight - Paid',
        dbTable: 'finance_purchase_orders',
        dbColumn: 'line_items (jsonb), total_taxable_amount, total_gst_amount, freight_loading_charges, grand_total_po_value, pending_payable_balance',
        propagatesTo: 'Procurement Commitment & Inventory Inward Value',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [
      {
        fromTable: 'inventory_godowns',
        fromCell: 'id, name, location_address, store_incharge_name, store_incharge_phone',
        toTable: 'finance_purchase_orders',
        toCell: 'delivery_godown_id, delivery_godown_name, godown_location_address, godown_incharge_name',
        relationLabel: 'Auto-fills Delivery Destination & Incharge',
        trigger: 'Select Delivery Godown',
      },
      {
        fromTable: 'finance_purchase_orders',
        fromCell: 'id, po_number, delivery_godown_id, vendor_id, cost_category_id, cost_centre_id',
        toTable: 'inventory_stock_entries',
        toCell: 'source_order_id, source_order_no, godown_id, vendor_id, cost_category_id, cost_centre_id',
        relationLabel: 'Tags Stock Inward Movement with PO & Cost Centre',
        trigger: 'Receive Stock Against PO',
      },
    ],
  },
  {
    formKey: 'inventoryGodowns',
    label: 'Inventory: Godown & Store Master',
    shortLabel: 'Godown & Store Master',
    categoryId: 'inventory_stock_management',
    categoryLabel: 'Inventory & Stock Management',
    stage: 'finance_inventory',
    primaryTable: 'inventory_godowns',
    upstreamTables: ['organizations', 'organization_offices', 'portal_projects', 'portal_project_locations'],
    downstreamTables: [
      'inventory_items',
      'inventory_stock_entries',
      'inventory_transfers',
      'inventory_allocations',
      'finance_purchase_orders',
      'finance_work_orders',
    ],
    summary:
      'Defines State/District/Tehsil/Block/Project Office and Village Godowns with store incharge contact details.',
    cells: [
      ...GEO_COMMON_CELLS('inventory_godowns', true),
      {
        formFieldKey: 'code',
        formCellLabel: 'Godown Code, Name, Type, Address & Store Incharge',
        sourceOrigin: 'User Entry + Office Hierarchy',
        dbTable: 'inventory_godowns',
        dbColumn: 'id, code, name, godown_type, location_address, store_incharge_name, store_incharge_phone',
        propagatesTo: 'PO Delivery Godown, WO Linked Godown & Stock Ledger',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'organization_offices',
        fromCell: 'id, office_level, office_name, state_name, district_name, address',
        toTable: 'inventory_godowns',
        toCell: 'office_id, office_level, office_name, state_name, district_name, location_address',
        relationLabel: 'Anchors Office-Level Stock Tracking',
        trigger: 'Select Office Level Scope',
      },
    ],
  },
  {
    formKey: 'inventoryCatalog',
    label: 'Inventory: Item & Asset Catalog (Stock Inward)',
    shortLabel: 'Item & Stock Inward',
    categoryId: 'inventory_stock_management',
    categoryLabel: 'Inventory & Stock Management',
    stage: 'finance_inventory',
    primaryTable: 'inventory_items / inventory_stock_entries',
    upstreamTables: [
      'inventory_godowns',
      'finance_vendor_accounts',
      'finance_purchase_orders',
      'cost_categories',
      'cost_centres',
    ],
    downstreamTables: ['inventory_transfers', 'inventory_allocations', 'Inventory Ledger Reports'],
    summary:
      'Maintains Item/Fixed Asset Catalog (`inventory_items`) and Opening/PO Purchase Stock Inward batches (`inventory_stock_entries`).',
    cells: [
      ...GEO_COMMON_CELLS('inventory_stock_entries', true),
      {
        formFieldKey: 'itemCode',
        formCellLabel: 'Item Code, Name, Category, Unit & Asset Tag',
        sourceOrigin: 'inventory_items.* / User Entry',
        dbTable: 'inventory_items',
        dbColumn: 'id, item_code, item_name, item_category, unit, asset_tag_serial_no, current_godown_id',
        propagatesTo: 'Stock Inward, Transfers & Beneficiary Allocations',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'unit',
        formCellLabel: 'Stock Inward Qty * Rate = Total Value + Source PO/WO',
        sourceOrigin: 'finance_purchase_orders / finance_vendor_accounts / inventory_godowns',
        dbTable: 'inventory_stock_entries',
        dbColumn: 'godown_id, item_id, quantity, unit_rate, total_value, source_order_type, source_order_no, cost_centre_id',
        propagatesTo: 'Closing Godown Stock Balance',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [
      {
        fromTable: 'inventory_items',
        fromCell: 'id, item_code, item_name, unit, asset_tag_serial_no',
        toTable: 'inventory_stock_entries',
        toCell: 'item_id, item_code, item_name, unit, asset_tag_serial_no',
        relationLabel: 'Standardizes Item Units & Asset Tags',
        trigger: 'Select Catalog Item',
      },
    ],
  },
  {
    formKey: 'inventoryTransfers',
    label: 'Inventory: Stock & Asset Transfer (Shifting)',
    shortLabel: 'Stock & Asset Transfer',
    categoryId: 'inventory_stock_management',
    categoryLabel: 'Inventory & Stock Management',
    stage: 'finance_inventory',
    primaryTable: 'inventory_transfers',
    upstreamTables: ['inventory_godowns', 'inventory_items', 'inventory_stock_entries', 'cost_categories', 'cost_centres'],
    downstreamTables: ['inventory_items (Custodian/Godown Update)', 'Inventory Ledger Reports'],
    summary:
      'Records stock & fixed asset shifting between Godowns or from Office to Project/Village with challan number and new custodian.',
    cells: [
      ...GEO_COMMON_CELLS('inventory_transfers', true),
      {
        formFieldKey: 'challanRefNo',
        formCellLabel: 'Challan Ref, From Godown -> To Godown/Village & New Custodian',
        sourceOrigin: 'inventory_godowns (From & To) + inventory_items',
        dbTable: 'inventory_transfers',
        dbColumn: 'challan_ref_no, transfer_date, from_godown_id, to_godown_id, to_village, item_id, quantity, new_custodian',
        propagatesTo: 'Deducts From-Godown Balance & Credits To-Godown Balance',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [
      {
        fromTable: 'inventory_godowns',
        fromCell: 'id (from), id (to)',
        toTable: 'inventory_transfers',
        toCell: 'from_godown_id, to_godown_id',
        relationLabel: 'Moves Stock Between Stores',
        trigger: 'Save Transfer Challan',
      },
    ],
  },
  {
    formKey: 'inventoryAllocations',
    label: 'Inventory: Village & Beneficiary Allocation',
    shortLabel: 'Beneficiary Allocation',
    categoryId: 'inventory_stock_management',
    categoryLabel: 'Inventory & Stock Management',
    stage: 'finance_inventory',
    primaryTable: 'inventory_allocations',
    upstreamTables: ['inventory_godowns', 'inventory_items', 'beneficiaries', 'cost_categories', 'cost_centres'],
    downstreamTables: ['Inventory Ledger Reports', 'Beneficiary Entitlement History'],
    summary:
      'Tracks final distribution/handover of materials or assets from a Godown to a Village, VDC/SHG, or Beneficiary Unique ID.',
    cells: [
      ...GEO_COMMON_CELLS('inventory_allocations', true),
      {
        formFieldKey: 'allocationRefNo',
        formCellLabel: 'Allocation Ref, Source Godown, Item & Recipient Beneficiary',
        sourceOrigin: 'inventory_godowns + inventory_items + beneficiaries.unique_id',
        dbTable: 'inventory_allocations',
        dbColumn: 'allocation_ref_no, godown_id, item_id, quantity, recipient_type, beneficiary_unique_id, recipient_name',
        propagatesTo: 'Deducts Godown Stock & Logs Beneficiary Issue',
        syncRule: 'Auto-Fetch',
      },
    ],
    edges: [],
  },
  {
    formKey: 'inventoryReports',
    label: 'Inventory: Stock & Asset Ledger Reports',
    shortLabel: 'Stock & Asset Reports',
    categoryId: 'inventory_stock_management',
    categoryLabel: 'Inventory & Stock Management',
    stage: 'finance_inventory',
    primaryTable: 'inventory_stock_entries + inventory_transfers + inventory_allocations',
    upstreamTables: [
      'inventory_godowns',
      'inventory_items',
      'inventory_stock_entries',
      'inventory_transfers',
      'inventory_allocations',
      'finance_purchase_orders',
      'finance_work_orders',
    ],
    downstreamTables: ['Excel / Ledger Exports'],
    summary:
      'Read-only aggregated stock ledger computing Opening + Inward + Transfer-In - Transfer-Out - Allocations by Godown, Office Level, Cost Centre, and Item.',
    cells: [
      {
        formFieldKey: 'closingBalance',
        formCellLabel: 'Live Godown Closing Stock & Asset Register',
        sourceOrigin: 'SUM(inward) + SUM(transfer_in) - SUM(transfer_out) - SUM(allocations)',
        dbTable: 'Computed View',
        dbColumn: 'godown_name, office_level, item_code, balance_qty, valuation',
        propagatesTo: 'Excel Reports & Procurement Reorder Check',
        syncRule: 'Auto-Calculated',
      },
    ],
    edges: [],
  },
  {
    formKey: 'tempForms',
    label: 'Create Own Forms (Custom Builder)',
    shortLabel: 'Create Own Forms',
    categoryId: 'custom_forms',
    categoryLabel: 'Custom Form Builder',
    stage: 'custom_forms',
    primaryTable: 'portal_custom_forms / portal_custom_form_submissions',
    upstreamTables: ['organizations', 'portal_projects', 'portal_project_locations'],
    downstreamTables: ['Dashboard BI', 'Excel Exports', 'portal_audit_logs'],
    summary:
      'Dynamic no-code form designer storing schema definitions in `portal_custom_forms.fields` (jsonb) and every field submission inside `portal_custom_form_submissions.responses` (jsonb).',
    cells: [
      ...GEO_COMMON_CELLS('portal_custom_form_submissions'),
      {
        formFieldKey: 'fields',
        formCellLabel: 'Dynamic Custom Fields Schema',
        sourceOrigin: 'Form Designer UI (Title, Field Type, Options, Required)',
        dbTable: 'portal_custom_forms',
        dbColumn: 'id, title, fields (jsonb), is_active, is_archived',
        propagatesTo: 'Dynamic Entry UI, Help Flow Catalog & BI Form List',
        syncRule: 'Manual Input',
      },
      {
        formFieldKey: 'responses',
        formCellLabel: 'Submitted Field Values',
        sourceOrigin: 'Custom Form Entry Inputs',
        dbTable: 'portal_custom_form_submissions',
        dbColumn: 'id, form_id, responses (jsonb), submitted_by_email',
        propagatesTo: 'Custom Form Table, BI Aggregations & Excel Export',
        syncRule: 'Manual Input',
      },
    ],
    edges: [
      {
        fromTable: 'portal_custom_forms',
        fromCell: 'id, title, fields',
        toTable: 'portal_custom_form_submissions',
        toCell: 'form_id, responses.<fieldId>',
        relationLabel: 'Validates & Stores Dynamic Responses',
        trigger: 'Submit Custom Form Entry',
      },
    ],
  },
];

function resolveRecordCount(
  spec: StaticFormFlowSpec,
  domainData: AllDomainData,
  portalCtx?: {
    organizations?: OrganizationRecord[];
    offices?: OrganizationOfficeRecord[];
    projects?: ProjectRecord[];
    projectLocations?: ProjectLocation[];
    locationDirectory?: LocationDirectoryEntry[];
    orgOfficeLocations?: OrgOfficeLocationEntry[];
  }
): number {
  if (!spec.countKey) return 0;
  if (spec.countKey === 'organizations') return portalCtx?.organizations?.length ?? domainData.organizations?.length ?? 0;
  if (spec.countKey === 'offices') return portalCtx?.offices?.length ?? 0;
  if (spec.countKey === 'projects') return portalCtx?.projects?.length ?? domainData.projects?.length ?? 0;
  if (spec.countKey === 'projectLocations') return portalCtx?.projectLocations?.length ?? domainData.projectLocations?.length ?? 0;
  if (spec.countKey === 'locationDirectory') {
    const bulkCount = portalCtx?.locationDirectory?.length ?? domainData.locationDirectory?.length ?? 0;
    const orgLocCount = portalCtx?.orgOfficeLocations?.length ?? 0;
    return bulkCount + orgLocCount;
  }
  if (spec.countKey === 'orgOfficeLocations') return portalCtx?.orgOfficeLocations?.length ?? 0;
  const val = domainData[spec.countKey];
  return Array.isArray(val) ? val.length : 0;
}

export function buildLiveDataFlowSnapshot(params: {
  uiConfig: PlatformUiConfig;
  tempForms: CustomForm[];
  domainData: AllDomainData;
  organizations?: OrganizationRecord[];
  offices?: OrganizationOfficeRecord[];
  projects?: ProjectRecord[];
  projectLocations?: ProjectLocation[];
  locationDirectory?: LocationDirectoryEntry[];
  orgOfficeLocations?: OrgOfficeLocationEntry[];
  recentAuditLogs?: DataFlowAuditEntry[];
}): DataFlowSnapshot {
  const {
    uiConfig,
    tempForms,
    domainData,
    organizations,
    offices,
    projects,
    projectLocations,
    locationDirectory,
    orgOfficeLocations,
    recentAuditLogs = [],
  } = params;

  const targetByKey = new Map(FORM_TARGET_CATALOG.map((item) => [item.key, item]));
  const visibilityForms = uiConfig.formVisibilityConfig || {};
  const validationForms = uiConfig.fieldValidationConfig || {};
  let activeValidationOverrides = 0;

  const builtInEntries: DataFlowFormEntry[] = STATIC_FLOW_SPECS.map((spec) => {
    const targetMeta = targetByKey.get(spec.formKey);
    const catalogFields = getFieldsForFormKey(spec.formKey);
    const catalogFieldMap = new Map(catalogFields.map((f) => [f.key, f]));
    const visRule = visibilityForms[spec.formKey];
    const formValidationOverrides = validationForms[spec.formKey] || {};

    const cellMappings: CellFlowMapping[] = spec.cells.map((cell) => {
      const catField = catalogFieldMap.get(cell.formFieldKey);
      const override = formValidationOverrides[cell.formFieldKey];
      const defaultReq = catField?.defaultRequired ?? (cell.syncRule === 'Auto-Generated PK' || cell.syncRule === 'Locked Scope');
      const isRequired = override ? override === 'required' : defaultReq;
      const isDynamicOverride = Boolean(override && (override === 'required') !== defaultReq);
      if (isDynamicOverride) activeValidationOverrides += 1;

      return {
        ...cell,
        isRequired,
        isDynamicOverride,
        overrideNote: isDynamicOverride
          ? `Owner Panel override: ${override === 'required' ? 'Required' : 'Optional'}`
          : undefined,
      };
    });

    // Include any catalog fields with active Owner validation overrides not explicitly listed above
    Object.entries(formValidationOverrides).forEach(([fieldKey, rule]) => {
      const alreadyIncluded = cellMappings.some((m) => m.formFieldKey === fieldKey);
      if (!alreadyIncluded && FORM_FIELD_CATALOG[spec.formKey]) {
        const catField = catalogFieldMap.get(fieldKey);
        if (catField) {
          const ruleRequired = rule === 'required';
          const isDynamicOverride = ruleRequired !== catField.defaultRequired;
          if (isDynamicOverride) activeValidationOverrides += 1;
          cellMappings.push({
            formFieldKey: fieldKey,
            formCellLabel: catField.label,
            sourceOrigin: 'Form Input',
            dbTable: spec.primaryTable,
            dbColumn: fieldKey,
            propagatesTo: 'Form Register & Export',
            syncRule: 'Manual Input',
            isRequired: ruleRequired,
            isDynamicOverride,
            overrideNote: isDynamicOverride
              ? `Owner Panel override: ${ruleRequired ? 'Required' : 'Optional'}`
              : undefined,
          });
        }
      }
    });

    return {
      formKey: spec.formKey,
      label: spec.label || targetMeta?.label || spec.formKey,
      shortLabel: spec.shortLabel || targetMeta?.shortLabel || spec.formKey,
      categoryId: spec.categoryId || targetMeta?.categoryId || 'operations',
      categoryLabel: spec.categoryLabel || targetMeta?.categoryLabel || 'Operations',
      stage: spec.stage,
      primaryTable: spec.primaryTable,
      upstreamTables: spec.upstreamTables,
      downstreamTables: spec.downstreamTables,
      recordCount: resolveRecordCount(spec, domainData, {
        organizations,
        offices,
        projects,
        projectLocations,
        locationDirectory,
        orgOfficeLocations,
      }),
      isHiddenForUsers: Boolean(visRule?.hidden),
      isDisabledForUsers: Boolean(visRule?.disabled),
      disabledMessage: visRule?.disabledMessage || '',
      isCustomForm: false,
      summary: spec.summary,
      cellMappings,
      tableEdges: spec.edges,
    };
  });

  // Live Custom Forms (automatically reflects every newly created or edited custom form)
  const customEntries: DataFlowFormEntry[] = (tempForms || []).map((cf) => {
    const customKey = `custom:${cf.id}`;
    const visRule = visibilityForms[customKey];
    const fieldCells: CellFlowMapping[] = [
      ...GEO_COMMON_CELLS('portal_custom_form_submissions').map((c) => ({
        ...c,
        isRequired: true,
        isDynamicOverride: false,
      })),
      ...(cf.fields || []).map((fld) => ({
        formFieldKey: fld.id,
        formCellLabel: `${fld.label} (${fld.type})`,
        sourceOrigin:
          fld.options && fld.options.length > 0
            ? `Custom Options: ${fld.options.slice(0, 4).join(', ')}${fld.options.length > 4 ? '…' : ''}`
            : `Custom ${fld.type} input`,
        dbTable: 'portal_custom_form_submissions',
        dbColumn: `responses->>'${fld.id}'`,
        propagatesTo: `${cf.title} Register, BI Metrics & Excel Export`,
        syncRule: 'Manual Input' as const,
        isRequired: Boolean(fld.required),
        isDynamicOverride: false,
      })),
    ];

    return {
      formKey: customKey,
      label: `Custom Form: ${cf.title}`,
      shortLabel: cf.title,
      categoryId: 'custom_forms',
      categoryLabel: 'Custom Form Builder (Live)',
      stage: 'custom_forms',
      primaryTable: 'portal_custom_form_submissions',
      upstreamTables: ['portal_custom_forms', 'organizations', 'portal_projects', 'portal_project_locations'],
      downstreamTables: ['Dashboard BI', 'Excel Exports', 'portal_audit_logs'],
      recordCount: cf.submissionCount ?? 0,
      isHiddenForUsers: Boolean(visRule?.hidden) || Boolean(cf.isArchived),
      isDisabledForUsers: Boolean(visRule?.disabled) || !cf.isActive,
      disabledMessage: visRule?.disabledMessage || (!cf.isActive ? 'Form is inactive' : ''),
      isCustomForm: true,
      summary:
        cf.description ||
        `Live custom form created by ${cf.createdByEmail || 'Admin'} with ${(cf.fields || []).length} custom field(s) writing to portal_custom_form_submissions.responses.`,
      cellMappings: fieldCells,
      tableEdges: [
        {
          fromTable: 'portal_custom_forms',
          fromCell: `id=${cf.id}, fields (${(cf.fields || []).length} cols)`,
          toTable: 'portal_custom_form_submissions',
          toCell: `form_id, responses (<${(cf.fields || []).map((f) => f.label).slice(0, 3).join(', ')}>)`,
          relationLabel: 'Live Custom Schema -> Submission JSONB',
          trigger: 'Custom Form Submit',
        },
      ],
    };
  });

  const forms = [...builtInEntries, ...customEntries];
  const allEdgesMap = new Map<string, TableRelationEdge>();
  forms.forEach((form) => {
    form.tableEdges.forEach((edge) => {
      const k = `${edge.fromTable}|${edge.fromCell}->${edge.toTable}|${edge.toCell}`;
      if (!allEdgesMap.has(k)) allEdgesMap.set(k, edge);
    });
  });

  const uniqueTables = new Set<string>();
  let totalCellMappings = 0;
  let totalRecords = 0;
  forms.forEach((f) => {
    f.primaryTable
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((t) => uniqueTables.add(t));
    totalCellMappings += f.cellMappings.length;
    totalRecords += f.recordCount;
  });

  const liveChanges: LiveChangeItem[] = [];

  if (uiConfig.updatedAt) {
    const hiddenCount = Object.values(visibilityForms).filter((v) => v?.hidden).length;
    const disabledCount = Object.values(visibilityForms).filter((v) => v?.disabled).length;
    liveChanges.push({
      id: `ui-cfg-${uiConfig.version}`,
      timestamp: uiConfig.updatedAt,
      category: 'UI & Validation',
      title: `Owner UI & Form Control Active (v${uiConfig.version})`,
      detail: `${activeValidationOverrides} dynamic field rule override(s), ${hiddenCount} hidden form(s), ${disabledCount} locked form(s) synced live via platform_ui_config.`,
      actor: uiConfig.updatedByEmail || 'Platform Owner',
    });
  }

  [...(tempForms || [])]
    .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))
    .slice(0, 6)
    .forEach((cf) => {
      liveChanges.push({
        id: `custom-form-${cf.id}`,
        timestamp: cf.updatedAt || cf.createdAt,
        category: 'Custom Form',
        title: `Custom Form "${cf.title}" (${cf.isArchived ? 'Archived' : cf.isActive ? 'Active' : 'Inactive'})`,
        detail: `${(cf.fields || []).length} field(s) mapped into portal_custom_form_submissions.responses (${cf.submissionCount ?? 0} submission(s)).`,
        actor: cf.createdByEmail,
      });
    });

  recentAuditLogs.slice(0, 20).forEach((log) => {
    const rt = String(log.resourceType || '').toLowerCase();
    const category: LiveChangeItem['category'] =
      rt.includes('ui')
        ? 'UI & Validation'
        : rt.includes('custom')
          ? 'Custom Form'
          : rt.includes('org') || rt.includes('project') || rt.includes('location') || rt.includes('office')
            ? 'Master Hierarchy'
            : 'Data Record';
    liveChanges.push({
      id: `audit-${log.id}`,
      timestamp: log.createdAt,
      category,
      title: `${log.action} · ${log.resourceType}`,
      detail: log.summary,
      actor: log.actorEmail,
    });
  });

  liveChanges.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

  return {
    generatedAt: new Date().toISOString(),
    uiConfigVersion: uiConfig.version,
    uiConfigUpdatedAt: uiConfig.updatedAt,
    uiConfigUpdatedBy: uiConfig.updatedByEmail,
    forms,
    allEdges: Array.from(allEdgesMap.values()),
    liveChanges,
    totals: {
      totalForms: forms.length,
      totalTables: uniqueTables.size,
      totalCellMappings,
      totalTableEdges: allEdgesMap.size,
      totalRecords,
      customFormsCount: customEntries.length,
      activeValidationOverrides,
    },
  };
}
