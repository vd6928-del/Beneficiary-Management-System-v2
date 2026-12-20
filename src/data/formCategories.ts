/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CROP_ROTATION_FORM_KEY,
  MIXED_INTERCROPPING_FORM_KEY,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY,
  SOIL_HEALTH_CARD_FORM_KEY,
} from './dynamicFormConsole';

export type FormCategoryId =
  | 'master_governance'
  | 'social_development'
  | 'watershed_development'
  | 'sustainable_agriculture'
  | 'climate_resilient_agriculture'
  | 'women_child_empowerment'
  | 'livelihoods_micro_enterprise'
  | 'livestock_animal_husbandry'
  | 'convergence_govt_schemes'
  | 'education_skill_development'
  | 'healthcare_nutrition'
  | 'environment_wildlife'
  | 'trainings_capacity_building'
  | 'rural_infra_renewable_energy'
  | 'drr_climate_resilience'
  | 'inventory_stock_management'
  | 'finance_grants_management'
  | 'surveys';

export interface FormCategoryDefinition {
  id: FormCategoryId;
  label: string;
}

export const FORM_CATEGORIES: readonly FormCategoryDefinition[] = [
  { id: 'surveys', label: 'Surveys' },
  { id: 'master_governance', label: 'Master & Governance' },
  { id: 'social_development', label: 'Social Development' },
  { id: 'trainings_capacity_building', label: 'Trainings & Capacity Building' },
  { id: 'watershed_development', label: 'Watershed Development' },
  { id: 'sustainable_agriculture', label: 'Sustainable Agriculture' },
  { id: 'climate_resilient_agriculture', label: 'Climate-Resilient Agriculture (CRA)' },
  { id: 'women_child_empowerment', label: 'Women and Child Empowerment' },
  { id: 'livelihoods_micro_enterprise', label: 'Livelihoods & Micro-Enterprise' },
  { id: 'livestock_animal_husbandry', label: 'Livestock & Animal Husbandry' },
  { id: 'convergence_govt_schemes', label: 'Convergence & Government Schemes' },
  { id: 'education_skill_development', label: 'Education & Skill Development' },
  { id: 'healthcare_nutrition', label: 'Healthcare & Nutrition' },
  { id: 'environment_wildlife', label: 'Environment & Wildlife' },
  { id: 'rural_infra_renewable_energy', label: 'Rural Infrastructure & Renewable Energy' },
  { id: 'drr_climate_resilience', label: 'Disaster Risk Reduction & Climate Resilience' },
  { id: 'inventory_stock_management', label: 'Inventory & Stock Management' },
  { id: 'finance_grants_management', label: 'Finance & Grants Management' },
] as const;

export const VALID_CATEGORY_IDS = new Set<FormCategoryId>(
  FORM_CATEGORIES.map((c) => c.id)
);

/**
 * Default thematic mapping for all existing Pre-defined & Master Forms.
 * Keeps every existing route, permission, and Firestore collection unchanged.
 */
export const DEFAULT_FORM_CATEGORY_MAP: Record<string, FormCategoryId> = {
  directory: 'master_governance',
  landRecords: 'master_governance',
  locationDirectory: 'master_governance',
  cra: 'climate_resilient_agriculture',
  [`cra:${CROP_ROTATION_FORM_KEY}`]: 'climate_resilient_agriculture',
  [`cra:${SOIL_HEALTH_CARD_FORM_KEY}`]: 'climate_resilient_agriculture',
  [`cra:${MIXED_INTERCROPPING_FORM_KEY}`]: 'climate_resilient_agriculture',
  [`cra:${ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY}`]: 'climate_resilient_agriculture',
  waterBudget: 'watershed_development',
  netPlan: 'watershed_development',
  rainfall: 'watershed_development',
  dugwell: 'watershed_development',
  waterStorageStructure: 'watershed_development',
  swcWork: 'watershed_development',
  sprinkler: 'sustainable_agriculture',
  cropDemo: 'sustainable_agriculture',
  cropCutting: 'sustainable_agriculture',
  convergence: 'convergence_govt_schemes',
  nutrition: 'healthcare_nutrition',
  trainings: 'trainings_capacity_building',
  financeGrants: 'finance_grants_management',
  financeBudgets: 'finance_grants_management',
  financeExpenses: 'finance_grants_management',
  financeMasters: 'finance_grants_management',
  financeBeneficiaryAccounts: 'finance_grants_management',
  financeVendorAccounts: 'finance_grants_management',
  financeCostCentres: 'finance_grants_management',
  financeWorkOrders: 'finance_grants_management',
  financePurchaseOrders: 'finance_grants_management',
  inventoryGodowns: 'inventory_stock_management',
  inventoryCatalog: 'inventory_stock_management',
  inventoryTransfers: 'inventory_stock_management',
  inventoryAllocations: 'inventory_stock_management',
  inventoryReports: 'inventory_stock_management',
  kharifCropSurvey: 'surveys',
  rabiCropSurvey: 'surveys',
  zaidCropSurvey: 'surveys',
};

const STORAGE_KEY = 'cra_portal_form_category_assignments_v1';

export function loadCustomCategoryAssignments(): Record<string, FormCategoryId> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, FormCategoryId> = {};
    for (const [formKey, catId] of Object.entries(parsed)) {
      if (typeof catId === 'string' && VALID_CATEGORY_IDS.has(catId as FormCategoryId)) {
        clean[formKey] = catId as FormCategoryId;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveCustomCategoryAssignments(
  overrides: Record<string, FormCategoryId>
): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearCustomCategoryAssignments(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
