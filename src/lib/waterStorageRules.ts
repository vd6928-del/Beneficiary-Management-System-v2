/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const WHS_OWNERSHIP_OPTIONS = [
  'Individual',
  'Community',
  'Gram Panchayat',
  'Other',
] as const;

export const WHS_STRUCTURE_TYPE_OPTIONS = [
  'Farm Pond',
  'Check Dam',
  'Stop Dam',
  'Earthen Check Dam (ECD)',
  'Percolation Tank',
] as const;

export const WHS_WORK_STATUS_OPTIONS = [
  'Planned',
  'Under Repair',
  'In Progress',
  'Completed',
] as const;

export const WHS_TYPE_OF_WORK_OPTIONS = ['New', 'Repair'] as const;

export const WHS_MONTH_OPTIONS = [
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

export const WHS_YEAR_OPTIONS = [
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

export function isWhsIndividualOwnership(ownership?: string | null): boolean {
  return String(ownership || '').trim().toLowerCase() === 'individual';
}

export function isWhsOtherOwnership(ownership?: string | null): boolean {
  return String(ownership || '').trim().toLowerCase() === 'other';
}

export function parseWhsNonNegativeNumber(value: unknown): number {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function computeWhsTotalContribution(
  cashContribution: unknown,
  kindShramdanContribution: unknown
): number {
  const cash = parseWhsNonNegativeNumber(cashContribution);
  const kind = parseWhsNonNegativeNumber(kindShramdanContribution);
  const total = cash + kind;
  return Number.isFinite(total) ? total : 0;
}

export interface WhsStorageMetrics {
  volumeM3: number;
  storageCapacityTcm: number;
  storageLiters: number;
  storageHaM: number;
  storageMcm: number;
}

/**
 * Computes raw numeric Volume (m³), Storage Capacity (TCM), and read-only companion units.
 * Zero / blank / invalid handling: if ANY dimension is 0 or blank or invalid, all outputs are strictly 0 (never NaN).
 */
export function computeWhsStorageMetrics(
  avgWidthM: unknown,
  avgHeightDepthM: unknown,
  avgLengthOrBackwaterM: unknown
): WhsStorageMetrics {
  const width = parseWhsNonNegativeNumber(avgWidthM);
  const height = parseWhsNonNegativeNumber(avgHeightDepthM);
  const length = parseWhsNonNegativeNumber(avgLengthOrBackwaterM);

  if (width <= 0 || height <= 0 || length <= 0) {
    return {
      volumeM3: 0,
      storageCapacityTcm: 0,
      storageLiters: 0,
      storageHaM: 0,
      storageMcm: 0,
    };
  }

  const volumeM3 = width * height * length;
  if (!Number.isFinite(volumeM3) || volumeM3 <= 0) {
    return {
      volumeM3: 0,
      storageCapacityTcm: 0,
      storageLiters: 0,
      storageHaM: 0,
      storageMcm: 0,
    };
  }

  return {
    volumeM3,
    storageCapacityTcm: volumeM3 / 1000,
    storageLiters: volumeM3 * 1000,
    storageHaM: volumeM3 / 10000,
    storageMcm: volumeM3 / 1000000,
  };
}

export function formatWhsVolumeM3(value: unknown): string {
  const n = parseWhsNonNegativeNumber(value);
  return n.toFixed(2);
}

export function formatWhsTcm(value: unknown): string {
  const n = parseWhsNonNegativeNumber(value);
  return n.toFixed(3);
}

export function formatWhsLiters(volumeM3: unknown): string {
  const v = parseWhsNonNegativeNumber(volumeM3);
  if (v <= 0) return '0';
  return Math.round(v * 1000).toLocaleString('en-IN');
}

export function formatWhsHaM(volumeM3: unknown): string {
  const v = parseWhsNonNegativeNumber(volumeM3);
  if (v <= 0) return '0.0000';
  return (v / 10000).toFixed(4);
}

export function formatWhsMcm(volumeM3: unknown): string {
  const v = parseWhsNonNegativeNumber(volumeM3);
  if (v <= 0) return '0.000000';
  return (v / 1000000).toFixed(6);
}

export function formatWhsCurrency(value: unknown): string {
  const n = parseWhsNonNegativeNumber(value);
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function validateWhsWorkDates(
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
