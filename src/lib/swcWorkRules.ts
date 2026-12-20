/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const SWC_OWNERSHIP_OPTIONS = [
  'Individual',
  'Community',
  'Gram Panchayat',
  'Other',
] as const;

export const SWC_WORK_CATEGORY_OPTIONS = [
  'Area Treatment',
  'Drainage Line Treatment (DLT)',
  'Biological / Vegetative Measures',
] as const;

export type SwcWorkCategory = (typeof SWC_WORK_CATEGORY_OPTIONS)[number];

export const SWC_ACTIVITIES_BY_CATEGORY: Record<SwcWorkCategory, readonly string[]> = {
  'Area Treatment': [
    'Contour Bunding',
    'Farm Bunding',
    'Continuous Contour Trench (CCT)',
    'Staggered Contour Trench (SCT)',
    'Water Absorption Trench (WAT)',
    'Stone Bunding',
  ],
  'Drainage Line Treatment (DLT)': [
    'Loose Boulder Structure (LBS)',
    'Gully Plugs (GP)',
    'Gabion',
    'Brushwood Check Dam',
    'Earthen Gully Plug (EGP)',
    'Nala Bund / Silt Detention Tank',
  ],
  'Biological / Vegetative Measures': [
    'Grass / Vetiver Slip Plantation',
    'Shelterbelt / Windbreak Plantation',
    'Afforestation (on degraded land)',
  ],
};

export const SWC_TYPE_OF_WORK_OPTIONS = ['New', 'Repair'] as const;

export const SWC_WORK_STATUS_OPTIONS = [
  'Planned',
  'Under Repair',
  'In Progress',
  'Completed',
] as const;

export const SWC_HAS_DIMENSIONS_OPTIONS = ['Yes', 'No'] as const;

export const SWC_MONTH_OPTIONS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const SWC_YEAR_OPTIONS = [
  '2020-21',
  '2021-22',
  '2022-23',
  '2023-24',
  '2024-25',
  '2025-26',
  '2026-27',
  '2027-28',
  '2028-29',
  '2029-30',
  '2030-31',
] as const;

export function getSwcActivitiesForCategory(category?: string | null): readonly string[] {
  const clean = String(category || '').trim() as SwcWorkCategory;
  return SWC_ACTIVITIES_BY_CATEGORY[clean] || [];
}

export function isSwcBiologicalCategory(category?: string | null): boolean {
  return String(category || '').trim() === 'Biological / Vegetative Measures';
}

export function isSwcIndividualOwnership(ownership?: string | null): boolean {
  return String(ownership || '').trim().toLowerCase() === 'individual';
}

export function isSwcOtherOwnership(ownership?: string | null): boolean {
  return String(ownership || '').trim().toLowerCase() === 'other';
}

export function parseSwcNonNegativeNumber(value: unknown): number {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function parseSwcNonNegativeInt(value: unknown): number {
  const n = parseSwcNonNegativeNumber(value);
  return n > 0 ? Math.floor(n) : 0;
}

export function computeSwcTotalContribution(
  cashContribution: unknown,
  kindShramdanContribution: unknown
): number {
  const cash = parseSwcNonNegativeNumber(cashContribution);
  const kind = parseSwcNonNegativeNumber(kindShramdanContribution);
  const total = cash + kind;
  return Number.isFinite(total) ? total : 0;
}

/**
 * Computes raw numeric Earthwork (m³) = No. of Units * Avg Width * Avg Height/Depth * Avg Length.
 * Zero / blank / invalid handling: if hasDimensions is 'No' OR any input is 0/blank/invalid,
 * returns strictly 0 (never NaN).
 */
export function computeSwcEarthworkCum(
  hasDimensions: string | null | undefined,
  numUnits: unknown,
  avgWidthM: unknown,
  avgHeightDepthM: unknown,
  avgLengthM: unknown
): number {
  if (String(hasDimensions || '').trim().toLowerCase() !== 'yes') return 0;
  const units = parseSwcNonNegativeNumber(numUnits);
  const width = parseSwcNonNegativeNumber(avgWidthM);
  const height = parseSwcNonNegativeNumber(avgHeightDepthM);
  const length = parseSwcNonNegativeNumber(avgLengthM);
  if (units <= 0 || width <= 0 || height <= 0 || length <= 0) return 0;
  const earthwork = units * width * height * length;
  return Number.isFinite(earthwork) && earthwork > 0 ? earthwork : 0;
}

export function formatSwcEarthwork(value: unknown): string {
  const n = parseSwcNonNegativeNumber(value);
  return n.toFixed(2);
}

export function formatSwcAreaHa(value: unknown): string {
  const n = parseSwcNonNegativeNumber(value);
  return n.toFixed(2);
}

export function formatSwcCurrency(value: unknown): string {
  const n = parseSwcNonNegativeNumber(value);
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function validateSwcWorkDates(
  startDate?: string | null,
  endDate?: string | null
): string | null {
  const s = String(startDate || '').trim();
  const e = String(endDate || '').trim();
  if (!s || !e) return null;
  if (e < s) {
    return 'Work End Date must be greater than or equal to Work Starting Date.';
  }
  return null;
}
