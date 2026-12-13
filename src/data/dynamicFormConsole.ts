/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type CropRotationSeason = 'Kharif' | 'Rabi' | 'Zayad';

export const CRA_THEME_LABEL = 'Climate-Resilient Agriculture (CRA)';
export const CROP_ROTATION_FORM_KEY = 'crop_rotation_practices';
export const CROP_ROTATION_FORM_LABEL = 'Crop Rotation Practices';
export const SOIL_HEALTH_CARD_FORM_KEY = 'soil_health_card_reports';
export const SOIL_HEALTH_CARD_FORM_LABEL = 'Soil Health Card Reports';
export const MIXED_INTERCROPPING_FORM_KEY = 'mixed_intercropping';
export const MIXED_INTERCROPPING_FORM_LABEL = 'Mixed & Intercropping';

export interface DynamicConsoleFormDef {
  key: string;
  label: string;
}

export interface DynamicConsoleThemeDef {
  label: string;
  forms: DynamicConsoleFormDef[];
}

export const DYNAMIC_CONSOLE_THEMES: DynamicConsoleThemeDef[] = [
  {
    label: CRA_THEME_LABEL,
    forms: [
      {
        key: CROP_ROTATION_FORM_KEY,
        label: CROP_ROTATION_FORM_LABEL,
      },
      {
        key: SOIL_HEALTH_CARD_FORM_KEY,
        label: SOIL_HEALTH_CARD_FORM_LABEL,
      },
      {
        key: MIXED_INTERCROPPING_FORM_KEY,
        label: MIXED_INTERCROPPING_FORM_LABEL,
      },
    ],
  },
];

export const CROP_ROTATION_SEASONS: CropRotationSeason[] = ['Kharif', 'Rabi', 'Zayad'];

export const SEASON_CROPS_MAP: Record<CropRotationSeason, string[]> = {
  Kharif: [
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
    'Fallow',
    'Other',
  ],
  Rabi: [
    'Wheat',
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
    'Fallow',
    'Other',
  ],
  Zayad: [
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
    'Fallow',
    'Other',
  ],
};

export const ALL_ROTATION_CROPS: string[] = Array.from(
  new Set([
    ...SEASON_CROPS_MAP.Kharif,
    ...SEASON_CROPS_MAP.Rabi,
    ...SEASON_CROPS_MAP.Zayad,
  ])
).filter((c) => c !== 'Other');

export const IRRIGATION_SOURCE_OPTIONS = [
  'Rainfed',
  'Dugwell',
  'Borewell',
  'Canal',
  'Pond',
  'River',
] as const;

export type IrrigationSourceOption = (typeof IRRIGATION_SOURCE_OPTIONS)[number];

export const IRRIGATION_AVAILABILITY_OPTIONS = ['Adequate', 'Limited', 'None'] as const;

export type IrrigationAvailabilityOption = (typeof IRRIGATION_AVAILABILITY_OPTIONS)[number];

export const BIO_INPUT_PRACTICE_OPTIONS = [
  'Legume Inclusion',
  'Vermicompost',
  'Jeevamrit',
  'Green Manure',
  'Zero/Minimum Tillage',
  'None',
] as const;

export type BioInputPracticeOption = (typeof BIO_INPUT_PRACTICE_OPTIONS)[number];

export const PRIMARY_OBJECTIVE_OPTIONS = [
  'Soil Fertility & Nitrogen Fixation',
  'Pest & Weed Control',
  'Fallow Land Utilization',
  'Income & Risk Diversification',
  'Water Efficiency',
] as const;

export type PrimaryObjectiveOption = (typeof PRIMARY_OBJECTIVE_OPTIONS)[number];

// Soil Health Card Reports (CRA Theme) Options
export const SHC_TESTING_LAB_OPTIONS = [
  'Government Soil Testing Lab',
  'KVK (Krishi Vigyan Kendra)',
  'Project / Partner Lab',
  'Soil Health Card (SHC) Portal',
  'Other',
] as const;

export const SHC_TESTING_STATUS_OPTIONS = [
  'Sample Collected',
  'Sent to Lab',
  'Report Received',
  'Soil Health Card Issued',
] as const;

export const SHC_STATUS_REQUIRING_REPORT_DATE = new Set<string>([
  'Report Received',
  'Soil Health Card Issued',
]);

export const SHC_SOIL_PH_OPTIONS = [
  'Acidic (< 6.5)',
  'Neutral (6.5 – 7.5)',
  'Alkaline (> 7.5)',
] as const;

export const SHC_EC_OPTIONS = [
  'Normal (< 1.0)',
  'Saline / High (1.0 – 2.0)',
  'Harmful (> 2.0)',
] as const;

export const SHC_ORGANIC_CARBON_OPTIONS = [
  'Low (< 0.50%)',
  'Medium (0.50% – 0.75%)',
  'High (> 0.75%)',
] as const;

export const SHC_NPK_LEVEL_OPTIONS = ['Low', 'Medium', 'High'] as const;

export const SHC_SULPHUR_OPTIONS = [
  'Deficient / Low',
  'Sufficient / Medium',
  'High',
] as const;

export const SHC_MICRONUTRIENTS_OPTIONS = ['Deficient', 'Sufficient'] as const;

export const SHC_RECOMMENDED_AMENDMENTS_OPTIONS = [
  'FYM / Compost',
  'Vermicompost',
  'Green Manure',
  'Bio-fertilizers (Rhizobium / PSB / Azotobacter)',
  'Lime Application (Acidic Soil)',
  'Gypsum Application (Alkaline / Sodic Soil)',
  'Balanced NPK / Micronutrient Dosage',
  'Crop Rotation / Legume Inclusion',
  'None',
] as const;

export const SHC_SAMPLING_DEPTH_SUGGESTIONS = [
  '0–15 cm (Plough Layer)',
  '0–20 cm',
  '15–30 cm (Sub-Surface)',
  '0–30 cm',
  '30–60 cm (Orchard / Deep Root)',
] as const;

// Mixed & Intercropping (CRA Theme) Options
export const MIXED_INTERCROPPING_CROPS_MAP: Record<CropRotationSeason, string[]> = {
  Kharif: [
    'Paddy (Rice)',
    'Maize',
    'Pigeon Pea (Arhar / Tur)',
    'Cotton',
    'Soybean',
    'Sugarcane',
    'Groundnut',
    'Sesame (Til)',
    'Black Gram (Urad)',
    'Green Gram (Moong)',
    'Sorghum (Jowar)',
    'Pearl Millet (Bajra)',
    'Finger Millet (Ragi)',
    'Kodo Millet',
    'Little Millet (Kutki)',
    'Foxtail Millet (Kangni)',
    'Barnyard Millet (Sanwa)',
    'Cowpea (Lobia)',
    'Horse Gram (Kulthi)',
    'Niger Seed (Ramtil)',
    'Castor',
    'Jute',
    'Vegetables',
    'Fodder',
    'Fallow',
    'Other',
  ],
  Rabi: [
    'Wheat',
    'Chickpea (Gram)',
    'Field Pea (Batri / Matar)',
    'Lentil (Masoor)',
    'Barley',
    'Oat',
    'Mustard',
    'Rapeseed (Toria)',
    'Coriander',
    'Cumin',
    'Linseed (Flaxseed)',
    'Safflower',
    'Potato',
    'Onion',
    'Garlic',
    'Vegetables',
    'Fenugreek (Methi)',
    'Fallow',
    'Other',
  ],
  Zayad: [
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
    'Other Vegetables',
    'Fallow',
    'Other',
  ],
};

export const CROPPING_PATTERN_OPTIONS = [
  'Mixed Broadcast',
  'Seed Mix',
  'Alternate Rows',
  'Strip / Inter-row',
  'Other',
] as const;

export const ADOPTION_SOURCE_OPTIONS = [
  'Traditional Practice',
  'Project Training / Demo',
  'Peer Farmer',
  'Self-initiative',
  'Government Initiative',
] as const;
