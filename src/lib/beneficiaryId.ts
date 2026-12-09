/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Beneficiary } from '../types';

export const BENEFICIARY_UNIQUE_ID_REGEX =
  /^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-\d{4,}$/;

export interface BeneficiaryGeoCombinationInput {
  stateName?: string | null;
  districtName?: string | null;
  blockName?: string | null;
  villageName?: string | null;
}

/**
 * Generates an uppercase alphanumeric segment code from a geographic name.
 * - State uses word initials when 2+ words exist (e.g. "Madhya Pradesh" -> "MP").
 * - Single-word or District/Block/Village names use first 3 alphanumeric chars (e.g. "Mandla" -> "MAN").
 */
export function formatGeoSegmentCode(value: string | null | undefined, preferInitials = false): string {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!cleaned) return '';

  const words = cleaned
    .split(/[^A-Za-z0-9]+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, '').toUpperCase())
    .filter(Boolean);

  if (words.length === 0) {
    let hash = 0;
    for (let i = 0; i < cleaned.length; i += 1) {
      hash = (hash * 31 + cleaned.charCodeAt(i)) >>> 0;
    }
    return hash.toString(36).toUpperCase().slice(0, 3).padStart(3, 'X');
  }

  if (preferInitials && words.length >= 2) {
    const initials = words
      .map((w) => w[0])
      .join('')
      .slice(0, 4);
    if (initials.length >= 2) return initials;
  }

  return words.join('').slice(0, 3).padEnd(2, 'X');
}

export function getMissingGeoFieldsForUniqueId(geo: BeneficiaryGeoCombinationInput): string[] {
  const missing: string[] = [];
  if (!String(geo.stateName || '').trim()) missing.push('State');
  if (!String(geo.districtName || '').trim()) missing.push('District');
  if (!String(geo.blockName || '').trim()) missing.push('Block');
  if (!String(geo.villageName || '').trim()) missing.push('Village');
  return missing;
}

/**
 * Builds the strict `STATE-DIST-BLOCK-VILLAGE` prefix from all 4 selected levels.
 * Returns null if State, District, Block, or Village is missing.
 */
export function buildCombinationUniqueIdPrefix(
  geo: BeneficiaryGeoCombinationInput
): string | null {
  if (getMissingGeoFieldsForUniqueId(geo).length > 0) {
    return null;
  }
  const stateCode = formatGeoSegmentCode(geo.stateName, true);
  const distCode = formatGeoSegmentCode(geo.districtName, false);
  const blockCode = formatGeoSegmentCode(geo.blockName, false);
  const villageCode = formatGeoSegmentCode(geo.villageName, false);
  if (!stateCode || !distCode || !blockCode || !villageCode) {
    return null;
  }
  return `${stateCode}-${distCode}-${blockCode}-${villageCode}`;
}

/**
 * Computes the next sequential `STATE-DIST-BLOCK-VILLAGE-0001` Unique ID
 * based on existing beneficiaries matching the same prefix.
 */
export function computeNextCombinationUniqueId(
  beneficiaries: Beneficiary[],
  geo: BeneficiaryGeoCombinationInput,
  excludeId?: string | null
): string {
  const prefix = buildCombinationUniqueIdPrefix(geo);
  if (!prefix) return '';

  const upperPrefix = `${prefix.toUpperCase()}-`;
  const existingIds = new Set<string>();
  let maxSerial = 0;

  for (const b of beneficiaries) {
    if (excludeId && b.id === excludeId) continue;
    const raw = String(b.uniqueId || '').trim().toUpperCase();
    if (!raw) continue;
    existingIds.add(raw);
    if (raw.startsWith(upperPrefix)) {
      const suffix = raw.slice(upperPrefix.length);
      if (/^\d+$/.test(suffix)) {
        const n = parseInt(suffix, 10);
        if (Number.isFinite(n) && n > maxSerial) {
          maxSerial = n;
        }
      }
    }
  }

  let nextNum = maxSerial + 1;
  let candidate = `${upperPrefix}${String(nextNum).padStart(4, '0')}`;
  while (existingIds.has(candidate)) {
    nextNum += 1;
    candidate = `${upperPrefix}${String(nextNum).padStart(4, '0')}`;
  }
  return candidate;
}

/**
 * Validates that a Unique ID strictly matches the State + District + Block (or GEN) + Village + 0001 combination.
 */
export function validateBeneficiaryCombinationUniqueId(
  uniqueId: string,
  geo: BeneficiaryGeoCombinationInput
): string | null {
  const missing = getMissingGeoFieldsForUniqueId(geo);
  if (missing.length > 0) {
    return `Please select ${missing.join(', ')} to generate a valid Unique ID (State-District-Block-Village-0001).`;
  }

  const normalized = String(uniqueId || '').trim().toUpperCase();
  const expectedPrefix = buildCombinationUniqueIdPrefix(geo);
  if (!expectedPrefix) {
    return 'Unable to build State-District-Block-Village Unique ID prefix.';
  }

  if (!BENEFICIARY_UNIQUE_ID_REGEX.test(normalized)) {
    return `Unique ID must follow the combination format ${expectedPrefix}-0001.`;
  }

  const parts = normalized.split('-');
  const actualPrefix = parts.slice(0, 4).join('-');
  const serialPart = parts[4] || '';
  const serialNum = parseInt(serialPart, 10);

  if (actualPrefix !== expectedPrefix) {
    return `Unique ID prefix (${actualPrefix}) does not match selected State-District-Block-Village (${expectedPrefix}).`;
  }

  if (!/^\d{4,}$/.test(serialPart) || !Number.isFinite(serialNum) || serialNum < 1) {
    return `Unique ID sequence must be a 4-digit serial starting from 0001 (e.g. ${expectedPrefix}-0001).`;
  }

  return null;
}
