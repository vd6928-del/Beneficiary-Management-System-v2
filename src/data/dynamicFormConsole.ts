/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type CropRotationSeason = 'Kharif' | 'Rabi' | 'Zayad';

export const CRA_THEME_LABEL = 'Climate-Resilient Agriculture (CRA)';
export const CROP_ROTATION_FORM_KEY = 'crop_rotation_practices';
export const CROP_ROTATION_FORM_LABEL = 'Crop Rotation Practices';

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
