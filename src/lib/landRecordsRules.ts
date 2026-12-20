/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const GENDER_OPTIONS = ['Male', 'Female', 'Other'] as const;

export const BENEFICIARY_CATEGORY_OPTIONS = [
  'General / Unreserved - UR',
  'OBC - Other Backward Class',
  'SC - Scheduled Castes',
  'ST - Scheduled Tribes',
  'Other',
] as const;

export function normalizeLinkedGender(raw?: string | null): string {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (lower === 'male' || lower === 'm') return 'Male';
  if (lower === 'female' || lower === 'f') return 'Female';
  if (lower === 'other' || lower === 'o') return 'Other';
  return clean;
}

export function normalizeLinkedCategory(raw?: string | null): string {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';
  const exact = BENEFICIARY_CATEGORY_OPTIONS.find(
    (opt) => opt.toLowerCase() === clean.toLowerCase()
  );
  if (exact) return exact;
  const lower = clean.toLowerCase();
  if (
    lower === 'ur' ||
    lower === 'gen' ||
    lower === 'general' ||
    lower.includes('unreserved') ||
    lower.includes('सामान्य')
  ) {
    return BENEFICIARY_CATEGORY_OPTIONS[0];
  }
  if (lower === 'obc' || lower.includes('other backward') || lower.includes('अन्य पिछड़ा')) {
    return BENEFICIARY_CATEGORY_OPTIONS[1];
  }
  if (lower === 'sc' || lower.includes('scheduled caste') || lower.includes('अनुसूचित जाति')) {
    return BENEFICIARY_CATEGORY_OPTIONS[2];
  }
  if (lower === 'st' || lower.includes('scheduled tribe') || lower.includes('अनुसूचित जनजाति')) {
    return BENEFICIARY_CATEGORY_OPTIONS[3];
  }
  if (lower === 'other' || lower === 'others' || lower.includes('अन्य')) {
    return BENEFICIARY_CATEGORY_OPTIONS[4];
  }
  return clean;
}

export const OWNERSHIP_TYPE_OPTIONS = [
  'Self-owned Land',
  'Joint',
  'Lease',
] as const;

export const LAND_TYPE_OPTIONS = [
  'Irrigated',
  'Unirrigated',
] as const;

export const SOIL_TYPE_OPTIONS = [
  'Jalodh Mitti (Alluvial Soil)',
  'Kali Mitti (Black / Regur Soil)',
  'Lal aur Peeli Mitti (Red & Yellow Soil)',
  'Laterite Soil',
  'Registani Mitti (Arid / Desert Soil)',
  'Saline & Alkaline Soil',
  'Peaty aur Daldali Mitti (Peaty & Marshy Soil)',
  'Forest & Mountain Soil',
] as const;

export const IRRIGATION_SOURCE_OPTIONS = [
  'Borewell',
  'Canal',
  'Pond',
  'Rainfed',
  'River',
  'Dugwell',
] as const;

export const IRRIGATION_STATUS_OPTIONS = [
  'Fully Irrigated',
  'Partially Irrigated',
  'Unirrigated',
] as const;

export const KHARIF_CROP_OPTIONS = [
  'Paddy (Rice)',
  'Maize',
  'Sorghum (Jowar)',
  'Pearl Millet (Bajra)',
  'Finger Millet (Ragi)',
  'Kodo Millet',
  'Little Millet (Kutki)',
  'Foxtail Millet (Kangni)',
  'Barnyard Millet (Sanwa)',
  'Pigeon Pea (Arhar / Tur)',
  'Black Gram (Urad)',
  'Green Gram (Moong)',
  'Cowpea (Lobia)',
  'Horse Gram (Kulthi)',
  'Soybean',
  'Groundnut',
  'Sesame (Til)',
  'Niger Seed (Ramtil)',
  'Castor',
  'Cotton',
  'Jute',
  'Sugarcane',
  'Turmeric',
  'Ginger',
  'Chilli',
  'Okra (Ladyfinger)',
  'Brinjal (Eggplant)',
  'Bottle Gourd',
  'Ridge Gourd',
  'Bitter Gourd',
  'Sponge Gourd',
  'Pumpkin',
  'Fodder Sorghum',
  'Napier Grass',
  'Other',
] as const;

export const RABI_CROP_OPTIONS = [
  'Wheat',
  'Barley',
  'Oat',
  'Chickpea (Gram)',
  'Field Pea (Batri / Matar)',
  'Lentil (Masoor)',
  'Grass Pea (Teora / Lathyrus)',
  'Mustard',
  'Rapeseed (Toria)',
  'Linseed (Flaxseed)',
  'Safflower',
  'Potato',
  'Onion',
  'Garlic',
  'Tomato',
  'Cauliflower',
  'Cabbage',
  'Radish',
  'Carrot',
  'Fenugreek (Methi)',
  'Coriander',
  'Cumin',
  'Green Pea',
  'Other',
] as const;

export const ZAYADI_CROP_OPTIONS = [
  'Summer Maize',
  'Summer Paddy',
  'Maize Fodder',
  'Pearl Millet Fodder',
  'Summer Moong (Green Gram)',
  'Summer Urad (Black Gram)',
  'Cowpea',
  'Summer Groundnut',
  'Summer Sesame (Til)',
  'Sunflower',
  'Watermelon',
  'Muskmelon',
  'Cucumber',
  'Bottle Gourd',
  'Ridge Gourd',
  'Bitter Gourd',
  'Sponge Gourd',
  'Pumpkin',
  'Ash Gourd',
  'Okra (Ladyfinger)',
  'Leafy Greens (Amaranthus / Bhaji)',
  'Other',
] as const;

export const MICRO_IRRIGATION_OPTIONS = [
  'Drip Irrigation',
  'Sprinkler Irrigation',
  'Flood / Surface Irrigation',
  'Rain Gun Irrigation',
  'Sub-surface Drip Irrigation',
  'None',
] as const;

export const LAND_SLOPE_OPTIONS = [
  'Flat',
  'Gentle Slope',
  'Steep',
  'Undulating',
] as const;

export const FOREST_REVENUE_LAND_OPTIONS = [
  'Private Revenue Land',
  'Forest Rights (FRA Patta)',
  'Common Land',
] as const;

export function parseAreaValue(value: string | number | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : 0;
  }
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function hasNumericInput(value: string | number | null | undefined): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return false;
  return Number.isFinite(Number(trimmed));
}

export function formatAreaValue(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  const rounded = Number(value.toFixed(4));
  return String(rounded);
}

/**
 * Automatically computes fallow land for a season whenever cultivable area is present:
 * Fallow Land = max(0, Cultivable Area - Season Sown Area).
 * Returns '' if Cultivable Area is blank.
 */
export function computeAutoSeasonFallow(
  cultivableAreaInput: string | number | null | undefined,
  seasonSownInput: string | number | null | undefined
): string {
  if (!hasNumericInput(cultivableAreaInput)) return '';
  const cultivable = parseAreaValue(cultivableAreaInput);
  const sown = parseAreaValue(seasonSownInput);
  const fallow = Math.max(0, Number((cultivable - sown).toFixed(4)));
  return formatAreaValue(fallow);
}

export interface SeasonalValidationResult {
  valid: boolean;
  errors: string[];
  kharifTotal: number;
  rabiTotal: number;
  zayadTotal: number;
  cultivableArea: number;
}

export function validateSeasonalLandAreas(params: {
  cultivableAreaHa: string | number;
  kharifSownAreaHa: string | number;
  kharifFallowLandHa: string | number;
  rabiSownAreaHa: string | number;
  rabiFallowLandHa: string | number;
  zayadSownAreaHa: string | number;
  zayadFallowLandHa: string | number;
}): SeasonalValidationResult {
  const cultivableArea = parseAreaValue(params.cultivableAreaHa);
  const kharifTotal = Number(
    (parseAreaValue(params.kharifSownAreaHa) + parseAreaValue(params.kharifFallowLandHa)).toFixed(4)
  );
  const rabiTotal = Number(
    (parseAreaValue(params.rabiSownAreaHa) + parseAreaValue(params.rabiFallowLandHa)).toFixed(4)
  );
  const zayadTotal = Number(
    (parseAreaValue(params.zayadSownAreaHa) + parseAreaValue(params.zayadFallowLandHa)).toFixed(4)
  );

  const errors: string[] = [];
  const EPS = 1e-6;

  if (kharifTotal - cultivableArea > EPS) {
    errors.push(
      `Kharif Sown Area + Kharif Fallow Land (${kharifTotal} ha) must be <= Cultivable Area (${cultivableArea} ha).`
    );
  }
  if (rabiTotal - cultivableArea > EPS) {
    errors.push(
      `Rabi Sown Area + Rabi Fallow Land (${rabiTotal} ha) must be <= Cultivable Area (${cultivableArea} ha).`
    );
  }
  if (zayadTotal - cultivableArea > EPS) {
    errors.push(
      `Zayad Sown Area + Zayad Fallow Land (${zayadTotal} ha) must be <= Cultivable Area (${cultivableArea} ha).`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    kharifTotal,
    rabiTotal,
    zayadTotal,
    cultivableArea,
  };
}

export interface TotalLandHoldingValidationResult {
  valid: boolean;
  error: string | null;
  totalLandHolding: number;
  expectedTotal: number;
  horticultureArea: number;
  fodderArea: number;
  barrenWastelandArea: number;
  difference: number;
  hasAnyInput: boolean;
}

export function validateTotalLandHolding(params: {
  totalLandHoldingHa: string | number;
  horticulturePlantationAreaHa: string | number;
  fodderPastureAreaHa: string | number;
  barrenWastelandNonAgriAreaHa: string | number;
}): TotalLandHoldingValidationResult {
  const hasAnyInput =
    hasNumericInput(params.totalLandHoldingHa) ||
    hasNumericInput(params.horticulturePlantationAreaHa) ||
    hasNumericInput(params.fodderPastureAreaHa) ||
    hasNumericInput(params.barrenWastelandNonAgriAreaHa);

  const totalLandHolding = Number(parseAreaValue(params.totalLandHoldingHa).toFixed(4));
  const horticultureArea = Number(parseAreaValue(params.horticulturePlantationAreaHa).toFixed(4));
  const fodderArea = Number(parseAreaValue(params.fodderPastureAreaHa).toFixed(4));
  const barrenWastelandArea = Number(parseAreaValue(params.barrenWastelandNonAgriAreaHa).toFixed(4));
  const expectedTotal = Number((horticultureArea + fodderArea + barrenWastelandArea).toFixed(4));
  const difference = Number((totalLandHolding - expectedTotal).toFixed(4));

  const EPS = 1e-6;
  const valid = Math.abs(difference) <= EPS;
  const error = valid
    ? null
    : `Total Land Holding (${formatAreaValue(totalLandHolding)} ha) must equal Horticulture / Plantation (${formatAreaValue(horticultureArea)} ha) + Fodder / Pasture (${formatAreaValue(fodderArea)} ha) + Barren Land / Wasteland / Non-Agricultural (${formatAreaValue(barrenWastelandArea)} ha) = ${formatAreaValue(expectedTotal)} ha.`;

  return {
    valid,
    error,
    totalLandHolding,
    expectedTotal,
    horticultureArea,
    fodderArea,
    barrenWastelandArea,
    difference,
    hasAnyInput,
  };
}

export interface IrrigationAreaValidationResult {
  valid: boolean;
  error: string | null;
  totalArea: number;
  netSownArea: number;
}

export function validateIrrigationAreaBreakdown(params: {
  label: string;
  selectedItems: string[];
  areaMap: Record<string, string | number>;
  netSownAreaHa: string | number;
  zeroValueKeys?: string[];
}): IrrigationAreaValidationResult {
  const zeroSet = new Set((params.zeroValueKeys || []).map((k) => k.trim().toLowerCase()));
  const netSownArea = Number(parseAreaValue(params.netSownAreaHa).toFixed(4));
  const rawTotal = params.selectedItems.reduce((sum, item) => {
    if (zeroSet.has(item.trim().toLowerCase())) return sum;
    return sum + parseAreaValue(params.areaMap[item]);
  }, 0);
  const totalArea = Number(rawTotal.toFixed(4));
  const EPS = 1e-6;
  const valid = totalArea - netSownArea <= EPS;
  const error = valid
    ? null
    : `Total ${params.label} Area (${formatAreaValue(totalArea)} ha) cannot exceed Net Sown Area (${formatAreaValue(netSownArea)} ha).`;

  return {
    valid,
    error,
    totalArea,
    netSownArea,
  };
}


