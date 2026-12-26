/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  AccessMode,
  SecurityRole,
  RolePermissions,
  ScopedRoleAssignment,
  TeamWorkAssignmentRow,
  TeamWorkCapabilities,
  TeamWorkAssignmentPayload,
} from './lib/roles';

export type {
  AccessMode,
  SecurityRole,
  RolePermissions,
  ScopedRoleAssignment,
  TeamWorkAssignmentRow,
  TeamWorkCapabilities,
  TeamWorkAssignmentPayload,
};

export type VillageType = string;

export const VILLAGES: string[] = [
  'Sukhram',
  'Ghughri',
  'Maldha',
  'Banar',
  'Majhgoan',
  'Gadadeori',
  'Jeora',
  'Bhaiswahi',
];

export type ModuleKey =
  | 'beneficiaries'
  | 'landRecords'
  | 'activities'
  | 'trainings'
  | 'nutritionLogs'
  | 'convergences'
  | 'sprinklers'
  | 'cropDemoRecords'
  | 'waterBudgets'
  | 'netPlans'
  | 'rainfallLogs'
  | 'dugwellLogs'
  | 'waterStorageStructures'
  | 'swcWorks'
  | 'cropCuttingLogs'
  | 'financeGrants'
  | 'financeBudgets'
  | 'financeExpenses'
  | 'financeMasters'
  | 'financeBeneficiaryAccounts'
  | 'financeVendorAccounts'
  | 'financeWorkOrders'
  | 'financePurchaseOrders'
  | 'costCategories'
  | 'costCentres'
  | 'inventoryGodowns'
  | 'inventoryItems'
  | 'inventoryStockEntries'
  | 'inventoryTransfers'
  | 'inventoryAllocations'
  | 'kharifCropSurveys'
  | 'rabiCropSurveys'
  | 'zaidCropSurveys';

export type AccountMode = 'own_admin' | 'assigned_role';

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  mobileNo?: string;
  photoUrl?: string | null;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  viewForms?: string[];
  editForms?: string[];
  hiddenForms?: string[];
  canCreateTempForms?: boolean;
  canCreateFieldWorkers?: boolean;
  canAssignVillagesToFieldWorkers?: boolean;
  workAssignmentRows?: TeamWorkAssignmentRow[];
  scopedRoleAssignments?: ScopedRoleAssignment[];
  organizationId?: string | null;
  organizationName?: string | null;
  assignedOrganizationIds?: string[];
  assignedProjectIds?: string[];
  stateName: string;
  districtName: string;
  assignedVillages: string[];
  hasOwnAdminAccount?: boolean;
  activeAccountMode?: AccountMode;
  ownerAdminUid?: string;
  isActive: boolean;
  isPlatformOwner?: boolean;
  lastLoginAt: string;
  createdAt: string;
}

export interface RoleInvitation {
  id: string;
  email: string;
  displayName: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  viewForms?: string[];
  editForms?: string[];
  hiddenForms?: string[];
  canCreateTempForms?: boolean;
  canCreateFieldWorkers?: boolean;
  canAssignVillagesToFieldWorkers?: boolean;
  workAssignmentRows?: TeamWorkAssignmentRow[];
  scopedRoleAssignments?: ScopedRoleAssignment[];
  organizationId?: string | null;
  organizationName?: string | null;
  assignedOrganizationIds?: string[];
  assignedProjectIds?: string[];
  stateName: string;
  districtName: string;
  assignedVillages: string[];
  ownerAdminUid?: string;
  invitedByUid: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: SecurityRole;
  ownerAdminUid?: string;
  projectId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  village?: string | null;
  summary: string;
  createdAt: string;
}

export type LocationScopeType = 'Project Village' | 'Office Level';

export const OFFICE_LEVEL_TYPES = [
  'State Level Office',
  'District Level Office',
  'Tehsil Level Office',
  'Block Level Office',
  'Project Office',
] as const;

export type OfficeLevelType = (typeof OFFICE_LEVEL_TYPES)[number];

export interface OrganizationOfficeRecord {
  id: string;
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  officeLevelType: OfficeLevelType;
  officeCode: string;
  officeName: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  address: string;
  inchargeName?: string;
  inchargePhone?: string;
  status: 'Active' | 'Inactive';
  ownerAdminUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  stateName: string;
  districtName: string;
  contactPerson?: string;
  contactEmail?: string;
  contactPhone?: string;
  status: 'Active' | 'Inactive';
  ownerAdminUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRecord {
  id: string;
  organizationId?: string;
  organizationName?: string;
  name: string;
  code: string;
  stateName: string;
  districtName: string;
  tehsil?: string;
  blockName?: string;
  clusterName?: string;
  description: string;
  status: 'Active' | 'Completed' | 'On Hold';
  ownerAdminUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface DropdownOptionRecord {
  id: string;
  fieldKey: string;
  value: string;
  ownerAdminUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: SecurityRole;
  createdAt: string;
}

export interface LocationDirectoryEntry {
  id: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
  ownerAdminUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrgOfficeLocationEntry {
  id: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  cityTownName: string;
  ownerAdminUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectLocation {
  id: string;
  projectId: string;
  stateName?: string;
  districtName?: string;
  tehsil: string;
  block: string;
  cluster: string;
  village: string;
  gramPanchayat: string;
  createdByUid: string;
  createdAt: string;
}

export interface ProjectTeamMember {
  id: string;
  projectId: string;
  memberName: string;
  memberEmail: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  viewForms?: string[];
  editForms?: string[];
  hiddenForms?: string[];
  canCreateTempForms?: boolean;
  canCreateFieldWorkers?: boolean;
  canAssignVillagesToFieldWorkers?: boolean;
  workAssignmentRows?: TeamWorkAssignmentRow[];
  assignedTehsil: string;
  assignedBlock: string;
  assignedCluster: string;
  assignedVillage: string;
  assignedVillages?: string[];
  assignedByUid: string;
  createdAt: string;
}

export type CustomFieldType =
  | 'text'
  | 'number'
  | 'mobile'
  | 'email'
  | 'date'
  | 'datetime'
  | 'select'
  | 'multiselect'
  | 'amount'
  | 'area_hectare'
  | 'area_acre'
  | 'unique_id'
  | 'textarea'
  | 'checkbox'
  | 'latlong'
  | 'photo'
  | 'document';

export interface CustomFormField {
  id: string;
  label: string;
  type: CustomFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface CustomForm {
  id: string;
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string | null;
  projectName?: string | null;
  title: string;
  description: string;
  fields: CustomFormField[];
  isActive: boolean;
  isArchived?: boolean;
  archivedAt?: string | null;
  archivedByUid?: string | null;
  archivedByEmail?: string | null;
  expiresAt?: string | null;
  ownerAdminUid?: string;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: SecurityRole;
  submissionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomFormSubmission {
  id: string;
  formId: string;
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string | null;
  projectName?: string | null;
  stateName?: string;
  districtName?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  gramPanchayat?: string;
  village: string;
  responses: Record<string, string | number | boolean>;
  submittedByUid: string;
  submittedByEmail: string;
  submittedByRole: SecurityRole;
  createdAt: string;
}

export interface RecordAuditGeoMetadata {
  createdByUid?: string;
  createdByEmail?: string;
  role?: SecurityRole;
  organizationId?: string;
  organizationName?: string;
  projectId?: string;
  projectName?: string;
  locationScopeType?: LocationScopeType;
  officeLevelType?: OfficeLevelType | '';
  officeId?: string;
  officeName?: string;
  officeAddress?: string;
  stateName?: string;
  districtName?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  gramPanchayat?: string;
  villageName?: string;
  month?: string;
  entryDate?: string;
  assignedVillages?: string[];
  createdAt: string;
}

export type RelationWithHead =
  | 'Self - Head (Mukhiya / Swayam)'
  | 'Husband (Pati)'
  | 'Wife (Patni)'
  | 'Son (Putra / Beta)'
  | 'Daughter (Putri / Beti)'
  | 'Father (Pita)'
  | 'Mother (Mata)'
  | 'Daughter-in-law (Bahu / Putravadhu)'
  | 'Son-in-law (Damad)'
  | 'Father-in-law (Sasur)'
  | 'Mother-in-law (Saas)'
  | 'Brother (Bhai)'
  | 'Sister (Behen)'
  | 'Brother-in-law (Devar / Jeth / Sala / Jija)'
  | 'Sister-in-law (Bhabhi / Nanad / Sali)'
  | 'Grandson (Pota / Nati)'
  | 'Granddaughter (Poti / Natin)'
  | 'Grandfather (Dada / Nana)'
  | 'Grandmother (Dadi / Nani)'
  | 'Uncle (Chacha / Tau / Mama / Fufa)'
  | 'Aunty (Chachi / Tai / Mami / Bua)'
  | 'Nephew (Bhatija / Bhanja)'
  | 'Niece (Bhatiji / Bhanji)'
  | 'Other Relative (Anya Rishtedar)';

export interface Beneficiary extends RecordAuditGeoMetadata {
  id: string;
  uniqueId: string;
  familyUniqueId?: string;
  memberUniqueId?: string;
  relationWithHead?: RelationWithHead | string;
  isHeadOfFamily?: boolean;
  isPrimaryBeneficiary?: boolean;
  name: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  dob?: string;
  age?: string;
  education?: string;
  occupation?: string;
  pinCode?: string;
  village: VillageType;
  cluster: string;
  gramPanchayat: string;
  samagraId?: string;
  aadhaarNo?: string;
  mobileNo?: string;
  hamletTola?: string;
  headOfHH?: 'Yes' | 'No';
  category?: string;
}

export interface CropRotationFormData {
  relatedFormKey: 'crop_rotation_practices';
  landRecordId?: string;
  khasraNumber: string;
  landType: string;
  ownershipType: string;
  landTypeOwnership: string;
  soilTypes: string[];
  sowingDate: string;
  previousCrops: string[];
  previousCropOther?: string;
  currentRotationCrops: string[];
  currentRotationCropOther?: string;
  nextPlannedCrop: string;
  areaUnderCropRotationHa: number;
  irrigationSource: string;
  irrigationAvailability: string;
  seedVariety: string;
  bioInputPractices: string[];
  primaryObjective: string;
  remarks: string;
  fieldPhoto?: string;
  geoTag?: string;
}

export interface SoilHealthCardFormData {
  relatedFormKey: 'soil_health_card_reports';
  landRecordId?: string;
  selectedLandRecordIds?: string[];
  selectedKhasras?: string[];
  aadhaarNo: string;
  mobileNo: string;
  khasraNumber: string;
  totalRakbaHa: number;
  sampleIdShcNo: string;
  sampleCollectionDate: string;
  samplingDepth: string;
  soilTypes: string[];
  testingLabSource: string;
  testingLabSourceOther?: string;
  testingStatus: string;
  reportShcDate: string;
  soilPh: string;
  electricalConductivity: string;
  organicCarbon: string;
  availableNitrogen: string;
  availablePhosphorus: string;
  availablePotassium: string;
  sulphur: string;
  micronutrients: string;
  recommendedAmendments: string[];
  soilHealthCardAttachment?: string;
  remarks?: string;
}

export interface MixedIntercroppingFormData {
  relatedFormKey: 'mixed_intercropping';
  landRecordId?: string;
  aadhaarNo: string;
  mobileNo: string;
  khasraNumber: string;
  totalRakbaHa: number;
  cultivableAreaHa: number;
  soilTypes: string[];
  sowingDate: string;
  primaryCrop: string;
  primaryCropOther?: string;
  companionCrops: string[];
  companionCropsOther?: string;
  seedVarietyUsed: string;
  croppingPattern: string;
  croppingPatternOther?: string;
  areaUnderMixedCroppingHa: number;
  irrigationSources: string[];
  adoptionSource: string;
  remarks?: string;
}

export type OrganicQuantityUnit = 'Quintal' | 'Liter';
export type OrganicReportingPeriodType = 'Monthly' | 'Quarterly' | 'Seasonally';

export interface OrganicCropUsageRow {
  cropName: string;
  inputName?: string;
  quantityUsed: number;
  unit: OrganicQuantityUnit;
  coveredAreaHa: number;
}

export interface OrganicFertilizersFormulationsFormData {
  relatedFormKey: 'organic_fertilizers_formulations';
  familyUniqueId?: string;
  memberUniqueId?: string;
  landRecordId?: string;
  aadhaarNo: string;
  mobileNo: string;
  khasraNumber: string;
  totalRakbaHa?: number;
  reportingPeriod: OrganicReportingPeriodType;
  reportingMonth?: string;
  reportingQuarter?: string;
  reportingPeriodDetail: string;
  cropSeasonFilter?: 'Kharif' | 'Rabi' | 'Zayad' | '';
  cropsSelected: string[];
  cropsOther?: string;
  fertilizersTabEnabled?: boolean;
  organicFertilizers: string[];
  fertilizerCropUsages: OrganicCropUsageRow[];
  fertilizerTotalQuintal?: number;
  fertilizerTotalLiter?: number;
  fertilizerTotalCoveredAreaHa?: number;
  formulationsTabEnabled?: boolean;
  organicFormulations: string[];
  formulationCropUsages: OrganicCropUsageRow[];
  formulationTotalQuintal?: number;
  formulationTotalLiter?: number;
  formulationTotalCoveredAreaHa?: number;
  remarks?: string;
}

export interface Form1CRAActivity extends RecordAuditGeoMetadata {
  id: string;
  cluster: string;
  gramPanchayat?: string;
  village: VillageType;
  uniqueId: string;
  nameOfFarmer: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  beneficiaryType: 'Direct' | 'Indirect';
  year: string;
  season: 'Kharif' | 'Rabi' | 'Zaid' | 'Zayad' | 'Whole Year' | string;
  theme: string;
  activityName: string;
  unit1Name: string;
  unit1Value: number;
  unit2Name?: string;
  unit2Value?: number;
  unit3Name?: string;
  unit3Value?: number;
  remark?: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
  formData?:
    | CropRotationFormData
    | SoilHealthCardFormData
    | MixedIntercroppingFormData
    | OrganicFertilizersFormulationsFormData
    | Record<string, unknown>;
}

export interface TrainingParticipant {
  familyUniqueId?: string;
  uniqueId: string;
  nameOfParticipant: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  category?: string;
  hamletTola?: string;
  aadhaarNo?: string;
  mobileNo?: string;
  village?: string;
  beneficiaryType?: 'Direct' | 'Indirect';
}

export interface Form2TrainingMeeting extends RecordAuditGeoMetadata {
  id: string;
  meetingId?: string; // 6-character alphanumeric unique meeting ID (e.g. "K7M4P2")
  cluster: string;
  gramPanchayat: string;
  village: VillageType;
  uniqueId: string;
  nameOfParticipant: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  aadhaarNo?: string;
  mobileNo: string;
  participants?: TrainingParticipant[];
  participantCount?: number;
  theme: string;
  activityName: string;
  dateOfTrainingMeeting: string;
  year: string;
  beneficiaryType: 'Direct' | 'Indirect';
  agenda: string;
  remarks?: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export interface Form3HealthNutrition extends RecordAuditGeoMetadata {
  id: string;
  cluster: string;
  village: VillageType;
  uniqueId: string;
  nameOfFarmer: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  beneficiaryType: 'Direct' | 'Indirect';
  year: string;
  season: 'Kharif' | 'Rabi' | 'Zaid' | 'Whole Year' | string;
  theme: string;
  activityName: string;
  areaHa: number;
  remark?: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export interface Form4Convergence extends RecordAuditGeoMetadata {
  id: string;
  cluster: string;
  village: VillageType;
  samagraId: string;
  nameOfBeneficiary: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  beneficiaryType: 'Direct' | 'Indirect';
  theme: string;
  khasraNo: string;
  areaPlannedHa: number;
  nameOfDepartment: string;
  typesOfActivitiesWork: string;
  activityName: string;
  length?: number;
  width?: number;
  height?: number;
  volumeCum?: number;
  capacityCrLiter?: number;
  lat?: number;
  long?: number;
  implementationBy: string;
  scheme: string;
  estimatedAmount: number;
  planSubmittedDate?: string;
  sanctionDate?: string;
  tsAs?: string;
  areaCoveredHa?: number;
  workStatus: 'Planned' | 'In Progress' | 'Completed' | 'Delayed';
  workStartingDate?: string;
  workCompletionDate?: string;
  completionYear?: string;
  actualExpenses?: number;
  evidencePhoto?: 'Yes' | 'No';
  evidenceProceedings?: 'Yes' | 'No';
  evidenceLetter?: 'Yes' | 'No';
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export interface Form5SprinklerActivity extends RecordAuditGeoMetadata {
  id: string;
  cluster: string;
  gramPanchayat: string;
  village: VillageType;
  year: string;
  nameOfFarmer: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  theme: string;
  activity: string;
  beneficiaryType: 'Direct' | 'Indirect';
  khasraNo: string;
  contributionAmount: number;
  receiptNo: string;
  uniqueId: string;
  mobileNo: string;
  areaCoveredHac: number;
  photo1?: string;
  photo2?: string;
  relatedDocuments?: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export interface Form8CropDemoRecord extends RecordAuditGeoMetadata {
  id: string;
  // 1. Project details
  sn?: string;
  nameOfProject: string;
  dist: string;
  block: string;
  cluster: string;
  gramPanchayat: string;
  village: VillageType;
  theme: string;
  activityName: string;
  year: string;
  season: string;

  // 2. Farmer Details
  farmerIdSamagra: string;
  nameOfFarmer: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other';
  beneficiaryType: 'Direct' | 'Indirect';
  totalAreaHa?: number;
  cultivableLandHa?: number;
  fallowLandHa?: number;
  areaInKharifHa?: number;
  areaInRabiHa?: number;
  demoAreaHa?: number;
  isSriSciDemoFarmer: 'Yes' | 'No';
  farmPreciseAppUser: 'Yes' | 'No';
  mobileNo: string;

  // 3. Crop Details
  mainCrop: string;
  demoCrop: string;
  sowingTransplantingDate?: string;
  nameOfIntercrop?: string;
  plantSpaceDetails?: string;

  // 4. Land Management
  soilTesting: 'Yes' | 'No';
  cropRotationHa?: number;
  mixedCroppingHa?: number;
  interCroppingHa?: number;

  // 5. Pest and disease management
  dashparniArkLiter?: number;
  nskeNeemarkLiter?: number;
  neemastraLiter?: number;
  trapCropName?: string;
  birdPerchesNo?: number;
  pheromoneTrapNo?: number;
  lightTrapNo?: number;
  yellowTrapNo?: number;

  // 6. Nutrient management
  greenManureCultivationHa?: number;
  useOfFym: 'Yes' | 'No';
  compostingPitsFym: 'Yes' | 'No';
  tetraVermiBed: 'Yes' | 'No';
  lowCostVermiBed: 'Yes' | 'No';
  nadep: 'Yes' | 'No';
  amrutKhadPits: 'Yes' | 'No';
  seedRootTreatment: 'Yes' | 'No';
  useOfWasteDecomposer: 'Yes' | 'No';
  jeevamrutLitre?: number;
  amrutPaniLitre?: number;
  vermiWashLitre?: number;

  // 7. Soil moisture conservation
  cropResidueMulching: 'Yes' | 'No';
  bbfAreaHa?: number;
  dripAreaHa?: number;
  sprinklerAreaHa?: number;
  waterBudgetingExercise?: string;

  // 8. Livestock
  livestockHealthCampGp?: string;
  goatRearing?: string;
  backyardPoultry?: string;
  cattleSheepPenning?: string;
  promotionOfFodderCrop?: string;
  silage?: string;

  // 9. Nutrition
  kitchenGardeningAreaHa?: number;
  multiLayerFarmingAreaHa?: number;
  cultivationOfMilletsAreaHa?: number;

  // 10. Capacity building
  beneficiaryFarmersExposure: 'Yes' | 'No';
  beneficiaryFfs: 'Yes' | 'No';
  beneficiaryAgroMetAdvisory: 'Yes' | 'No';
  beneficiaryBrc: 'Yes' | 'No';

  // 11. Expense details
  expOnSeed?: number;
  expOnSowing?: number;
  expOnFertilizer?: number;
  expOnWeeding?: number;
  expOnIrrigation?: number;
  expOnTools?: number;
  expOnIpm?: number;
  expOnNpm?: number;
  otherExp?: number;
  totalExp?: number;

  // 12. Harvesting details
  totalProductionKg?: number;
  sellValue?: number;
  netProfit?: number;

  // 13. Documentation
  photo1?: string;
  photo2?: string;
  relatedDocuments?: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export interface WaterStructureRow {
  id: string;
  name: string;
  rateHint?: number;
  countOrHa: string;
  totalCapacityCrL: string;
  actualStorageCrL: string;
  fillingsCount: string;
  evaporationPct: string;
}

export interface WaterImportRow {
  id: string;
  source: string;
  pumpCount: string;
  dischargeLph: string;
  daysPerYear: string;
  hoursPerDay: string;
}

export interface DrinkingWaterRow {
  id: string;
  usage: string;
  count: string;
  dailyNeedLiters: string;
  days: string;
}

export interface NonAgriEtRow {
  id: string;
  landType: string;
  areaHa: string;
  etMm: string;
}

export interface CropWaterRow {
  id: string;
  cropName: string;
  rainfedAreaHa: string;
  rainfedReqPerHa: string;
  floodAreaHa: string;
  floodReqPerHa: string;
  microAreaHa: string;
}

export type WaterBudgetSeason = 'Kharif (Monsoon)' | 'Rabi (Winter)' | 'Zaid (Summer)';

export interface WaterBudgetData {
  season?: WaterBudgetSeason;
  soilMoisturePct: string;
  groundwaterPct: string;
  structures: WaterStructureRow[];
  imports: WaterImportRow[];
  drinking: DrinkingWaterRow[];
  nonAgriEt: NonAgriEtRow[];
  kharifMajor: CropWaterRow[];
  kharifVegetables: CropWaterRow[];
  kharifBiSeasonal: CropWaterRow[];
  kharifPerennial: CropWaterRow[];
  rabiMajor: CropWaterRow[];
  rabiVegetables: CropWaterRow[];
  summerCrops: CropWaterRow[];
}

export interface Form9WaterBudgetRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  season?: WaterBudgetSeason;
  monthYear: string;
  villageAreaHa: number;
  rainfallMm: number;
  totalRainfallWater: number;
  totalNaturalWater: number;
  structuresWater: number;
  importedWater: number;
  totalAvailableWater: number;
  drinkingWaterNeed: number;
  nonAgriEtLoss: number;
  waterLeftForCrops: number;
  kharifTotalWater: number;
  kharifWaterIndex: number;
  remainingAfterKharif: number;
  rabiSummerTotalWater: number;
  finalWaterBalance: number;
  rabiWaterIndex: number;
  status: 'Safe' | 'Unsafe';
  budgetData: WaterBudgetData;
}

// Form 10: भूमि नियोजन पत्रिका (Net Planning Form)
export interface NetPlanCultivationRow {
  id: string;
  season: string; // मौसम
  irrigationType: string; // सिंचित या असिंचित
  cropType: string; // फसल का प्रकार
  areaHa: string; // क्षेत्र (हेक्टर)
  grainProduction: string; // उत्पादन - अनाज
  fodderProduction: string; // उत्पादन - चारा
}

export interface NetPlanLandCapabilityColumn {
  areaHa: string; // क्षेत्र (हेक्टर)
  slopePct: string; // ढलान (%)
  soilDepthCm: string; // मिट्टी की गहराई (से.मी.)
  soilType: string; // मिट्टी के प्रकार
  erosionStatus: string; // कटाव की स्थिति
}

export interface NetPlanLandCapability {
  irrigated: NetPlanLandCapabilityColumn; // सिंचित क्षेत्र
  unirrigated: NetPlanLandCapabilityColumn; // असिंचित क्षेत्र
  wasteland: NetPlanLandCapabilityColumn; // बंजर भूमि
}

export interface NetPlanWastelandWorkRow {
  id: string;
  treatment: string; // उपचार
  areaCoveredHa?: string; // आच्छादित क्षेत्र (हे.)
  lengthM: string; // लम्बाई (मी.)
  widthM: string; // चौड़ाई (मी.)
  heightM: string; // ऊँचाई (मी.)
  plantCount: string; // पौधों की संख्या
  plantType: string; // पौधों का प्रकार
  speciesCounts?: Record<string, string>; // प्रत्येक प्रजाति के लिए अलग पौधों की संख्या
  implementingAgency?: string; // क्रियान्वयन एजेंसी
}

export interface NetPlanNalaWorkRow {
  id: string;
  treatmentType: string; // उपचार का प्रकार
  number?: string; // संख्या
  areaCoveredHa?: string; // आच्छादित क्षेत्र (हे.)
  lengthM: string; // लम्बाई (मी.)
  widthM: string; // चौड़ाई (मी.)
  avgHeightM: string; // ऊँचाई (मी.) (सभी ऊँचाईयों का औसत)
  totalEarthworkCum: string; // जमीन पर कुल घन खुदाई
  implementingAgency?: string; // क्रियान्वयन एजेंसी
}

export interface NetPlanCultivableWorkRow {
  id: string;
  irrigationType: string; // सिंचित / असिंचित
  treatmentType: string; // उपचार का प्रकार
  bundNo: string; // बाँध क्रमांक
  number?: string; // संख्या
  areaCoveredHa?: string; // आच्छादित क्षेत्र (हे.)
  proposedLength: string; // प्रस्तावित लंबाई
  currentDimensions: string; // वर्तमान (चौ.ग.ऊ.)
  proposedDimensions: string; // प्रस्तावित (चौ.ग.ऊ.)
  outlet: string; // निकास
  plantSpeciesName?: string; // पौधे की प्रजाति का नाम
  plantCount?: string; // पौधों की संख्या
  speciesCounts?: Record<string, string>; // प्रत्येक प्रजाति के लिए अलग पौधों की संख्या
  plantTypeAndCount: string; // पौधों का प्रकार एवं संख्या (legacy)
}

export interface NetPlanData {
  // Linked identifiers (stored inside net_plan_data JSONB)
  familyUniqueId?: string;
  landRecordId?: string;

  // Page 1: वर्तमान में जमीन का उपयोग
  cultivationRows: NetPlanCultivationRow[];
  wastelandBreakdown: {
    grazingLandHa: string; // (अ) चराई की जमीन
    bushesLandHa: string; // (ब) झाड़ियाँ
    stonyLandHa: string; // (स) पथरीली जमीन
  };
  landCapability: NetPlanLandCapability;

  // Page 2: 1. बंजर भूमि पर होने वाले कार्य
  wastelandActivities: {
    afforestation: boolean; // वनीकरण
    fodderDevelopment: boolean; // चारा विकास
    agroforestry: boolean; // वन खेती
    fruitFodder: boolean; // फल, चारा
  };
  wastelandWorks: NetPlanWastelandWorkRow[];

  // Page 2: 2. नाला उपचार
  nalaWorks: NetPlanNalaWorkRow[];

  // Page 3: 3. खेती योग्य जमीन में होने वाले कार्य
  cultivableActivities: {
    unirrigatedSingleCrop: boolean; // असिंचित एक फसली
    unirrigatedDoubleCrop: boolean; // असिंचित दो फसली
    irrigatedMultiCrop: boolean; // सिंचित भूमि दो/तीन फसली
    agriHorticulture: boolean; // कृषि, फलोउद्यान
  };
  cultivableWorks: NetPlanCultivableWorkRow[];

  // Page 3: हस्ताक्षर (Signatures / Verification Names)
  signatures: {
    farmerCouple: string; // किसान दंपत्ति के हस्ताक्षर
    technicalWorker: string; // तकनीकी कार्यकर्ता के हस्ताक्षर
    vasundharaSevak: string; // वसुंधरा सेवक के हस्ताक्षर
    communityOrganizer: string; // सामुदायिक संगठक के हस्ताक्षर
  };
}

export interface Form10NetPlanRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  farmerName: string;
  uniqueId: string;
  khasraNo: string;
  planDate: string;
  totalAreaHa: number;
  irrigatedLandHa: number;
  unirrigatedLandHa: number;
  wastelandHa: number;
  netPlanData: NetPlanData;
}

// Form 11: Daily Rainfall Measurement & Rain Gauge Log Sheet (IMD Format)
export interface RainfallDayEntry {
  day: number; // 1..31
  observationTime: string; // default "08:30 AM"
  rainfallMm: string; // numeric string e.g. "0.0", "14.5" or "Tr" (Trace < 0.1 mm)
  duration: string; // Rain Start - End Time / Duration
  remarks: string; // Weather Intensity & Field Remarks (Drizzle / Heavy / Hail / Overflow)
}

export interface RainfallLogData {
  entries: Record<string, RainfallDayEntry>; // keyed by zero-padded day "01".."31"
}

export interface Form11RainfallRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  villageCode: string;
  gramPanchayat: string;
  cluster: string;
  stationId: string;
  gaugeType: 'Manual / Ordinary' | 'Automatic (AWS)';
  gpsCoordinates: string;
  year: string; // 4-digit year e.g. "2026"
  month: string; // "January" .. "December"
  monthNumber: number; // 1..12
  monthYear: string; // e.g. "July 2026"
  observerName: string;
  observerMobile: string;
  standardObservationTime: string; // "08:30 AM IST"
  totalMonthlyRainfallMm: number;
  normalRainfallMm?: number | null;
  totalRainyDays: number; // days with rainfall >= 2.5 mm
  totalDryDays: number; // days with 0.0 mm or Trace ("Tr")
  highest24HrRainfallMm: number;
  highest24HrDate: string;
  departureFromNormalPct?: number | null;
  observerSignatureDate: string;
  verifiedByDate: string;
  rainfallData: RainfallLogData;
}

export interface RainfallStationSetupRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  villageCode: string;
  gramPanchayat: string;
  cluster: string;
  stationId: string;
  gaugeType: 'Manual / Ordinary' | 'Automatic (AWS)';
  gpsCoordinates: string;
  observerName: string;
  observerMobile: string;
  standardObservationTime: string;
  updatedAt?: string;
}

// Form 12: Dugwell Groundwater Level Monitoring & Measurement Form
export interface DugwellBaselineRow {
  wellCode: string; // Auto-generated read-only well code
  ownership?: '' | 'Community' | 'Individual';
  ownerName: string; // Owner Name & Father/Husband
  gpsCoordinates: string; // Lat / Long
  yearOfConst: string; // Year of Construction
  wellDiameterM: string; // Well Dia. (m)
  parapetHeightM: string; // Parapet Height (agl, m)
  totalDepthFromMpM: string; // Total Depth from MP (m)
  liningType: '' | 'P' | 'K' | 'R'; // P = Pucca/Lined, K = Kuchha/Unlined, R = Ring Well
  pumpingMode: '' | 'E' | 'D' | 'S' | 'M'; // E = Electric, D = Diesel, S = Solar, M = Manual/None
}

export interface DugwellMeasurementRow {
  srNo: number;
  wellCode: string;
  observationDateTime: string;
  depthToWaterMpM: string; // Depth to Water from MP (A) [m]
  parapetHeightM: string; // Parapet Height (B) [m]
  waterLevelBglM: string; // Water Level bgl (A - B) [m]
  waterColumnM: string; // Water Column [m] = Total Depth - A
  wellStatus: '' | 'Static' | 'Pumping' | 'Dry' | 'Silted';
  waterQualityRemarks: string;
}

export interface DugwellMonitoringData {
  baselineWells: DugwellBaselineRow[];
  measurementLogs: DugwellMeasurementRow[];
}

export interface Form12DugwellRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  villageCode: string;
  gramPanchayat: string;
  cluster: string;
  watershedName: string;
  hydrologicalYear: string; // e.g. "2025-26"
  monitoringFrequency: 'Monthly' | 'Pre & Post Monsoon';
  observerName: string;
  totalObservationWells: number;
  totalMeasurementsLogged: number;
  preMonsoonAvgBglM?: number | null;
  postMonsoonAvgBglM?: number | null;
  netSeasonalRiseM?: number | null;
  totalDrySiltedWells: number;
  observerSignature: string;
  verifiedBy: string;
  dugwellData: DugwellMonitoringData;
}

// Form 13: Crop Cutting Data (Demonstration Plot vs Control Plot, 2m x 2m CCE)
export interface CropCuttingRow {
  srNo: number;
  farmerName: string;
  year: string;
  season: string;
  crop: string;
  gpsCoordinates: string;
  // Demonstration plot
  demoAreaGunthaR: string;
  demoAreaSqM: string;
  demoAreaAcre: string;
  demoCutCount: number;
  demoCut1G: string;
  demoCut2G: string;
  demoCut3G: string;
  demoCut4G: string;
  demoCut5G: string;
  demoTotalGrainKg: string;
  demoYieldKgPerPlot: string;
  demoProductivityKgHa: string;
  // Control plot
  controlAreaGunthaR: string;
  controlAreaSqM: string;
  controlAreaAcre: string;
  controlCutCount: number;
  controlCut1G: string;
  controlCut2G: string;
  controlCut3G: string;
  controlCut4G: string;
  controlCut5G: string;
  controlTotalGrainKg: string;
  controlYieldKgPerPlot: string;
  controlProductivityKgHa: string;
}

export interface CropCuttingSheetData {
  rows: CropCuttingRow[];
}

export interface Form13CropCuttingRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  gramPanchayat: string;
  cluster: string;
  year: string;
  season: string;
  crop: string;
  totalFarmerRows: number;
  avgDemoProductivityKgHa?: number | null;
  avgControlProductivityKgHa?: number | null;
  productivityGainPct?: number | null;
  observerName: string;
  cropCuttingData: CropCuttingSheetData;
}

export interface LandRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  gramPanchayat?: string;
  cluster?: string;
  farmerName?: string;
  familyUniqueId?: string;
  uniqueId?: string;
  fatherHusbandName?: string;
  gender?: 'Male' | 'Female' | 'Other' | '';
  category?: string;
  ownershipType: string;
  khasraNumber: string;
  landType: string;
  soilTypes: string[];
  totalLandHoldingHa: number;
  cultivableAreaHa: number;
  netSownAreaHa: number;
  kharifSownAreaHa: number;
  kharifFallowLandHa: number;
  rabiSownAreaHa: number;
  rabiFallowLandHa: number;
  zayadSownAreaHa: number;
  zayadFallowLandHa: number;
  irrigationSources: string[];
  irrigationSourceAreas?: Record<string, number>;
  irrigationStatus: string;
  majorKharifCrops: string[];
  majorRabiCrops: string[];
  horticulturePlantationAreaHa: number;
  majorZayadiCrops: string[];
  microIrrigationSystems: string[];
  irrigationMethodAreas?: Record<string, number>;
  landSlope: string;
  forestRevenueLandType: string;
  existingTreesCount: number;
  fodderPastureAreaHa: number;
  barrenWastelandNonAgriAreaHa?: number;
  bushesScrubLandAreaHa?: number;
  stonyLandAreaHa?: number;
  cultivableWastelandAreaHa?: number;
  organicFarmingAreaHa: number;
  gpsCoordinates: string;
}

export interface WaterStorageStructureRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  gramPanchayat?: string;
  cluster?: string;
  ownership: string; // Individual | Community | Gram Panchayat | Other
  ownershipOtherName?: string;
  familyUniqueId: string; // TEXT — preserve leading zeros
  memberUniqueId: string; // TEXT — preserve leading zeros
  beneficiaryName: string;
  fatherHusbandName: string;
  gender: string;
  aadhaarNumber: string; // TEXT — preserve leading zeros & precision
  mobileNumber: string; // TEXT — preserve leading zeros & precision
  khasraNumber: string; // TEXT
  totalAreaHa: number;
  structureType: string;
  workYear: string;
  workMonth: string;
  workStartingDate: string;
  workEndDate: string;
  workStatus: string;
  typeOfWork: string;
  gpsCoordinates: string;
  estimatedCost: number;
  totalActualExpenses: number;
  cashContribution: number;
  kindShramdanContribution: number;
  totalContribution: number;
  avgWidthM: number;
  avgHeightDepthM: number;
  avgLengthOrBackwaterM: number;
  volumeM3: number; // raw numeric
  storageCapacityTcm: number; // raw numeric (volumeM3 / 1000)
  beforeWorkPhoto: string;
  beforeWorkPhotoGps?: string;
  beforeWorkPhotoCapturedAt?: string;
  duringWorkPhoto?: string;
  duringWorkPhotoGps?: string;
  duringWorkPhotoCapturedAt?: string;
  afterWorkPhoto: string;
  afterWorkPhotoGps?: string;
  afterWorkPhotoCapturedAt?: string;
  remarks?: string;
}

export interface SwcWorkRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  gramPanchayat?: string;
  cluster?: string;
  ownership: string; // Individual | Community | Gram Panchayat | Other
  ownershipOtherName?: string;
  familyUniqueId: string; // TEXT — preserve leading zeros
  memberUniqueId: string; // TEXT — preserve leading zeros
  beneficiaryName: string;
  fatherHusbandName: string;
  gender: string;
  aadhaarNumber: string; // TEXT — preserve leading zeros & precision
  mobileNumber: string; // TEXT — preserve leading zeros & precision
  khasraNumber: string; // TEXT
  totalAreaHa: number;
  swcWorkCategory: string; // Area Treatment | Drainage Line Treatment (DLT) | Biological / Vegetative Measures
  activityWork: string;
  typeOfWork: string; // New | Repair
  workStatus: string; // Planned | Under Repair | In Progress | Completed
  workYear: string;
  workMonth: string;
  workStartingDate: string;
  workEndDate: string;
  gpsCoordinates: string;
  estimatedCost: number;
  totalActualExpenses: number;
  cashContribution: number;
  kindShramdanContribution: number;
  totalContribution: number;
  hasDimensions: string; // Yes | No
  numUnits: number;
  avgWidthM: number;
  avgHeightDepthM: number;
  avgLengthM: number;
  earthworkCum: number; // raw numeric (numUnits * avgWidthM * avgHeightDepthM * avgLengthM)
  saplingsSlipsCount?: number;
  areaTreatedHa: number;
  beforeWorkPhoto: string;
  beforeWorkPhotoGps?: string;
  beforeWorkPhotoCapturedAt?: string;
  duringWorkPhoto?: string;
  duringWorkPhotoGps?: string;
  duringWorkPhotoCapturedAt?: string;
  afterWorkPhoto: string;
  afterWorkPhotoGps?: string;
  afterWorkPhotoCapturedAt?: string;
  remarks?: string;
}

export interface KharifCropEntry {
  cropName: string;
  otherCropName?: string;
  areaHa?: number;
}

export interface KharifCropSurveyRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  gramPanchayat?: string;
  cluster?: string;
  uniqueId: string;
  farmerName: string;
  gender: 'Male' | 'Female' | 'Other' | '';
  fatherHusbandName: string;
  category: string;
  aadhaarNo: string;
  mobileNo: string;
  surveySeason: 'Kharif';
  surveyYear: string;
  landRecordId?: string;
  landOwnership: string;
  khasraNumber: string;
  soilType: string;
  totalAreaHa: number;
  totalAreaSownHa: number;
  otherUseTypes: string[];
  otherUseAreaBreakdown: Record<string, number>;
  totalAreaInOtherUseHa: number;
  fallowAreaHa: number;
  numberOfCropsSown: number;
  cropEntries: KharifCropEntry[];
  cropNamesSummary: string;
  totalProductionQuintal: number;
  grossValueOfProduce: number;
  costOfCultivation: number;
  netIncome: number;
}

export type RabiCropEntry = KharifCropEntry;

export type RabiIrrigationSystem =
  | 'Individual'
  | 'Collective'
  | 'Unirrigated (Rainfed)'
  | '';

export interface RabiCropSurveyRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  gramPanchayat?: string;
  cluster?: string;
  uniqueId: string;
  farmerName: string;
  gender: 'Male' | 'Female' | 'Other' | '';
  fatherHusbandName: string;
  category: string;
  aadhaarNo: string;
  mobileNo: string;
  surveySeason: 'Rabi';
  surveyYear: string;
  landRecordId?: string;
  landOwnership: string;
  khasraNumber: string;
  soilType: string;
  totalAreaHa: number;
  totalAreaSownHa: number;
  otherUseTypes: string[];
  otherUseAreaBreakdown: Record<string, number>;
  totalAreaInOtherUseHa: number;
  fallowAreaHa: number;
  numberOfCropsSown: number;
  cropEntries: RabiCropEntry[];
  cropNamesSummary: string;
  irrigationSystem: RabiIrrigationSystem;
  irrigationSources: string[];
  otherIrrigationSourceName: string;
  irrigatedSprinklerHa: number;
  irrigatedDripHa: number;
  irrigatedRaingunHa: number;
  irrigatedSurfaceFloodHa: number;
  totalIrrigatedAreaHa: number;
  sourceDugWellHa: number;
  sourceTubewellHa: number;
  sourceRiverHa: number;
  sourceFarmPondHa: number;
  sourceCheckDamHa: number;
  sourceEarthenCheckDamHa: number;
  sourceOtherStructureHa: number;
  sourceWiseTotalIrrigatedAreaHa: number;
  irrigationSupportedBy: string;
  totalProductionQuintal: number;
  grossValueOfProduce: number;
  costOfCultivation: number;
  netIncome: number;
}

export type ZaidCropEntry = KharifCropEntry;

export type ZaidIrrigationSystem =
  | 'Individual'
  | 'Collective'
  | 'Unirrigated (Rainfed)'
  | '';

export interface ZaidCropSurveyRecord extends RecordAuditGeoMetadata {
  id: string;
  village: VillageType;
  gramPanchayat?: string;
  cluster?: string;
  uniqueId: string;
  farmerName: string;
  gender: 'Male' | 'Female' | 'Other' | '';
  fatherHusbandName: string;
  category: string;
  aadhaarNo: string;
  mobileNo: string;
  surveySeason: 'Zaid';
  surveyYear: string;
  landRecordId?: string;
  landOwnership: string;
  khasraNumber: string;
  soilType: string;
  totalAreaHa: number;
  totalAreaSownHa: number;
  otherUseTypes: string[];
  otherUseAreaBreakdown: Record<string, number>;
  totalAreaInOtherUseHa: number;
  fallowAreaHa: number;
  numberOfCropsSown: number;
  cropEntries: ZaidCropEntry[];
  cropNamesSummary: string;
  irrigationSystem: ZaidIrrigationSystem;
  irrigationSources: string[];
  otherIrrigationSourceName: string;
  irrigatedSprinklerHa: number;
  irrigatedDripHa: number;
  irrigatedRaingunHa: number;
  irrigatedSurfaceFloodHa: number;
  totalIrrigatedAreaHa: number;
  sourceDugWellHa: number;
  sourceTubewellHa: number;
  sourceRiverHa: number;
  sourceFarmPondHa: number;
  sourceCheckDamHa: number;
  sourceEarthenCheckDamHa: number;
  sourceOtherStructureHa: number;
  sourceWiseTotalIrrigatedAreaHa: number;
  irrigationSupportedBy: string;
  totalProductionQuintal: number;
  grossValueOfProduce: number;
  costOfCultivation: number;
  netIncome: number;
}

export type FinanceGrantStatus =
  | 'Sanctioned'
  | 'Partially Received'
  | 'Received'
  | 'Closed';

export interface FinanceGrantRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  financialYear: string;
  receiptDate: string;
  grantCode: string;
  donorName: string;
  grantTitle: string;
  trancheNo: string;
  sanctionedAmount: number;
  receivedAmount: number;
  paymentMode: string;
  referenceNo: string;
  bankAccount: string;
  utilizationDeadline: string;
  status: FinanceGrantStatus;
  remarks: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export type FinanceBudgetStatus = 'Draft' | 'Approved' | 'Revised' | 'Frozen';

export interface FinanceBudgetRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  financialYear: string;
  budgetCode: string;
  budgetHead: string;
  subHead: string;
  linkedGrantId: string;
  linkedGrantTitle: string;
  allocatedAmount: number;
  revisedAmount: number;
  q1Allocation: number;
  q2Allocation: number;
  q3Allocation: number;
  q4Allocation: number;
  status: FinanceBudgetStatus;
  remarks: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export type FinanceExpenseApprovalStatus = 'Pending' | 'Approved' | 'Paid' | 'Rejected';

export type FinanceExpensePayeeType = 'beneficiary' | 'vendor' | 'other';

export interface FinanceExpenseBeneficiaryItem {
  accountId: string;
  beneficiaryId?: string;
  uniqueId?: string;
  name?: string;
  fatherHusbandName?: string;
  aadhaarNo?: string;
  mobileNo?: string;
  panNumber?: string;
  panVerificationStatus?: string[];
  bankName?: string;
  branchName?: string;
  accountNumber?: string;
  ifscCode?: string;
  organizationName?: string;
  projectName?: string;
  stateName?: string;
  districtName?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  gramPanchayat?: string;
  village?: string;
  entryDate?: string;
  remarks?: string;
}

export interface FinanceExpensePayeeDetails {
  // Common / Identity
  uniqueId?: string;
  name?: string;
  mobileNo?: string;
  aadhaarNo?: string;
  panNumber?: string;
  // Bank Details
  accountType?: string;
  accountHolderName?: string;
  bankName?: string;
  branchName?: string;
  accountNumber?: string;
  ifscCode?: string;
  // Beneficiary-specific
  beneficiaryId?: string;
  fatherHusbandName?: string;
  panVerificationStatus?: string[];
  gramPanchayat?: string;
  village?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  entryDate?: string;
  // Multi-beneficiary selection snapshot
  selectedCount?: number;
  beneficiaries?: FinanceExpenseBeneficiaryItem[];
  // Vendor-specific
  vendorType?: string;
  constitutionType?: string;
  contactPersonName?: string;
  legalName?: string;
  tradeName?: string;
  vendorState?: string;
  vendorDistrict?: string;
  city?: string;
  pinCode?: string;
  fullAddress?: string;
  alternateMobileNo?: string;
  emailId?: string;
  gstRegistrationStatus?: string;
  gstinUin?: string;
  tdsApplicable?: string;
  tdsSectionRate?: string;
  lowerNilTdsCertNo?: string;
  msmeUdyamNo?: string;
  msmeEnterpriseType?: string;
  msmeMajorActivity?: string;
  status?: string;
  // Scope / Meta
  organizationName?: string;
  projectName?: string;
  stateName?: string;
  districtName?: string;
  remarks?: string;
}

export interface FinanceExpenseRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  financialYear: string;
  expenseDate: string;
  voucherNo: string;
  linkedBudgetId: string;
  budgetHead: string;
  subHead: string;
  linkedGrantId: string;
  linkedGrantTitle: string;
  activityTheme: string;
  payeeType?: FinanceExpensePayeeType;
  payeeAccountId?: string;
  payeeUniqueId?: string;
  payeeDetails?: FinanceExpensePayeeDetails;
  vendorPayeeName: string;
  paymentMode: string;
  referenceNo: string;
  grossAmount: number;
  tdsDeduction: number;
  netAmount: number;
  billInvoiceNo: string;
  approvalStatus: FinanceExpenseApprovalStatus;
  description: string;
  remarks: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export type FinanceMasterItemType = 'budget_head' | 'sub_head' | 'activity';

export type FinanceMasterStatus = 'Active' | 'Inactive';

export interface FinanceMasterRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  itemType: FinanceMasterItemType;
  code: string;
  name: string;
  categoryType: string;
  parentHeadId: string;
  parentHeadName: string;
  parentSubHeadId: string;
  parentSubHeadName: string;
  unitOfMeasure: string;
  status: FinanceMasterStatus;
  remarks: string;
}

export type PanVerificationStatus =
  | 'Pending'
  | 'Verified / Active'
  | 'Invalid / Inactive'
  | 'Name Mismatch';

export interface FinanceBeneficiaryAccountRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  gramPanchayat?: string;
  beneficiaryId: string;
  beneficiaryUniqueId: string;
  beneficiaryName: string;
  fatherHusbandName: string;
  aadhaarNo: string;
  mobileNo: string;
  panNumber: string;
  panVerificationStatus: PanVerificationStatus[];
  bankName: string;
  branchName: string;
  ifscCode: string;
  accountNumber: string;
  remarks: string;
  aadhaarAttachment?: string;
  panAttachment?: string;
  bankPassbookAttachment?: string;
}

export interface FinanceVendorAccountRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  uniqueId: string;
  vendorType: string;
  constitutionType: string;
  contactPersonName: string;
  legalName: string;
  tradeName: string;
  vendorState: string;
  vendorDistrict: string;
  city: string;
  pinCode: string;
  fullAddress: string;
  tdsApplicable: 'Yes' | 'No';
  lowerNilTdsCertNo: string;
  tdsSectionRate: string;
  gstRegistrationStatus: string;
  gstinUin: string;
  mobileNo: string;
  alternateMobileNo: string;
  emailId: string;
  aadhaarNo: string;
  panNumber: string;
  msmeUdyamNo: string;
  msmeEnterpriseType: string;
  msmeMajorActivity: string;
  accountType: string;
  accountHolderName: string;
  bankName: string;
  branchName: string;
  bankAccountNumber: string;
  ifscCode: string;
  status: 'Active' | 'Inactive' | 'Blacklisted';
  remarks: string;
  bankProofAttachment: string;
}

export type CostAllocationStatus = 'Active' | 'Inactive';

export type CostAllocationScope =
  | 'All Modules'
  | 'Finance Only'
  | 'Projects & Activities'
  | 'Beneficiary & Inputs';

export type CostCentreType =
  | 'Project'
  | 'Activity / Program'
  | 'Beneficiary / Group'
  | 'Department / Unit'
  | 'Village / Cluster'
  | 'General';

export interface CostAllocationSelection {
  costCategoryId: string;
  costCategoryName: string;
  costCentreId: string;
  costCentreName: string;
}

export interface CostCategoryRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  code: string;
  name: string;
  allocationScope: CostAllocationScope;
  allowRevenueItems: boolean;
  allowNonRevenueItems: boolean;
  description: string;
  status: CostAllocationStatus;
  remarks: string;
}

export interface CostCentreRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  costCategoryId: string;
  costCategoryName: string;
  code: string;
  name: string;
  centreType: CostCentreType;
  linkedProjectId?: string;
  linkedProjectName?: string;
  description: string;
  status: CostAllocationStatus;
  remarks: string;
}

export type InventoryGodownType =
  | 'Project Office Main Store'
  | 'Block Store'
  | 'Cluster Sub-Store'
  | 'Village Storage Point';

export type InventoryGodownStatus = 'Active' | 'Inactive';

export interface InventoryGodownRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  code: string;
  name: string;
  godownType: InventoryGodownType;
  locationAddress: string;
  storeInchargeName: string;
  storeInchargePhone: string;
  capacityNote: string;
  status: InventoryGodownStatus;
  remarks: string;
}

export type InventoryItemCategory = 'Consumable Material' | 'Fixed Asset';

export type InventoryUnit = 'Kg' | 'Litre' | 'Piece' | 'Packet' | 'Set' | 'Meter';

export type AssetCondition = 'Working' | 'Under Repair' | 'Damaged';

export interface InventoryItemRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  itemCode: string;
  itemName: string;
  itemCategory: InventoryItemCategory;
  subCategory: string;
  unit: InventoryUnit;
  assetTagSerialNo: string;
  purchaseValue: number;
  purchaseDate: string;
  assetCondition: AssetCondition;
  assignedCustodian: string;
  currentProjectId: string;
  currentProjectName: string;
  currentGodownId: string;
  currentGodownName: string;
  reorderLevel: number;
  status: 'Active' | 'Inactive';
  description: string;
  remarks: string;
}

export type InventoryStockEntryType = 'Opening Stock' | 'Purchase / Inward';

export interface InventoryStockEntryRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  entryType: InventoryStockEntryType;
  entryDate: string;
  voucherInvoiceNo: string;
  godownId: string;
  godownName: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemCategory: InventoryItemCategory;
  unit: InventoryUnit;
  assetTagSerialNo: string;
  quantity: number;
  unitRate: number;
  totalValue: number;
  vendorId: string;
  vendorName: string;
  sourceOrderType?: 'PO' | 'WO' | '';
  sourceOrderId?: string;
  sourceOrderNo?: string;
  remarks: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export type InventoryTransferType =
  | 'Office to Village / Store'
  | 'Project to Project'
  | 'Store to Store';

export interface InventoryTransferRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  transferDate: string;
  challanRefNo: string;
  transferType: InventoryTransferType;
  fromProjectId: string;
  fromProjectName: string;
  fromGodownId: string;
  fromGodownName: string;
  toProjectId: string;
  toProjectName: string;
  toGodownId: string;
  toGodownName: string;
  toVillage?: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemCategory: InventoryItemCategory;
  unit: InventoryUnit;
  assetTagSerialNo: string;
  quantity: number;
  newCustodian: string;
  assetCondition: AssetCondition;
  remarks: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export type InventoryAllocationTargetType = 'Village' | 'VDC / SHG' | 'Beneficiary';

export interface InventoryAllocationRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  handoverDate: string;
  allocationRefNo: string;
  godownId: string;
  godownName: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemCategory: InventoryItemCategory;
  unit: InventoryUnit;
  assetTagSerialNo: string;
  quantity: number;
  recipientType: InventoryAllocationTargetType;
  beneficiaryId: string;
  beneficiaryUniqueId: string;
  recipientName: string;
  vdcShgName: string;
  handoverBy: string;
  remarks: string;
  costCategoryId?: string;
  costCategoryName?: string;
  costCentreId?: string;
  costCentreName?: string;
}

export type WorkOrderUnit =
  | 'Cum'
  | 'Sqm'
  | 'Rmt'
  | 'Nos'
  | 'Mandays'
  | 'LS'
  | 'Hour'
  | 'Day'
  | 'Other';

export type OrderGstRate = 0 | 5 | 12 | 18 | 28;

export type WorkOrderStatus =
  | 'Draft'
  | 'Issued'
  | 'In Progress'
  | 'Partially Billed'
  | 'Completed'
  | 'Cancelled';

export interface WorkOrderLineItem {
  id: string;
  srNo: number;
  description: string;
  unit: WorkOrderUnit;
  quantity: number;
  rate: number;
  baseAmount: number;
  gstPct: OrderGstRate;
  gstAmount: number;
  totalLineAmount: number;
}

export interface FinanceWorkOrderRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  gramPanchayat?: string;
  workOrderNo: string;
  workOrderDate: string;
  financialYear: string;
  costCategoryId: string;
  costCategoryName: string;
  costCentreId: string;
  costCentreName: string;
  vendorId: string;
  vendorName: string;
  vendorGstin: string;
  vendorPan: string;
  vendorMobile: string;
  workTitle: string;
  siteReference: string;
  workStartDate: string;
  expectedCompletionDate: string;
  linkedGodownId: string;
  linkedGodownName: string;
  orderStatus: WorkOrderStatus;
  lineItems: WorkOrderLineItem[];
  subTotalBaseAmount: number;
  totalGstAmount: number;
  grossWorkOrderValue: number;
  retentionPct: number;
  retentionAmount: number;
  tdsPct: number;
  tdsAmount: number;
  netPayableCeiling: number;
  billedPaidAmount: number;
  remainingBalance: number;
  remarks: string;
}

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Approved'
  | 'Issued to Vendor'
  | 'Partially Received'
  | 'Fully Received'
  | 'Closed'
  | 'Cancelled';

export interface PurchaseOrderLineItem {
  id: string;
  srNo: number;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemCategory: InventoryItemCategory | (string & {});
  subCategory?: string;
  hsnSacCode?: string;
  uom: string;
  orderedQty: number;
  unitPrice: number;
  discountAmount: number;
  taxableAmount: number;
  gstPct: OrderGstRate;
  gstAmount: number;
  lineTotal: number;
  receivedQty: number;
  pendingQty: number;
}

export interface FinancePurchaseOrderRecord extends RecordAuditGeoMetadata {
  id: string;
  village?: VillageType;
  gramPanchayat?: string;
  poNumber: string;
  poDate: string;
  financialYear: string;
  costCategoryId: string;
  costCategoryName: string;
  costCentreId: string;
  costCentreName: string;
  vendorId: string;
  vendorName: string;
  vendorGstin: string;
  vendorPan: string;
  vendorMobile: string;
  deliveryGodownId: string;
  deliveryGodownName: string;
  godownLocationAddress: string;
  godownInchargeName: string;
  godownInchargePhone: string;
  expectedDeliveryDate: string;
  poStatus: PurchaseOrderStatus;
  lineItems: PurchaseOrderLineItem[];
  totalTaxableAmount: number;
  totalGstAmount: number;
  freightLoadingCharges: number;
  grandTotalPoValue: number;
  invoicedPaidAmount: number;
  pendingPayableBalance: number;
  remarks: string;
}


