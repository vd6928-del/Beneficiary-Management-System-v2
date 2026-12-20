/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Beneficiary, RelationWithHead } from '../types';

export const FAMILY_UNIQUE_ID_REGEX =
  /^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-F\d{4,}$/;

export const FAMILY_MEMBER_UNIQUE_ID_REGEX =
  /^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-F\d{4,}-\d{2,}$/;

export const LEGACY_BENEFICIARY_UNIQUE_ID_REGEX =
  /^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-\d{4,}$/;

export const BENEFICIARY_UNIQUE_ID_REGEX =
  /^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-(?:F\d{4,}-\d{2,}|\d{4,})$/;

export const SELF_HEAD_RELATION_VALUE: RelationWithHead = 'Self - Head (Mukhiya / Swayam)';
export const DEFAULT_OTHER_RELATION_VALUE: RelationWithHead = 'Other Relative (Anya Rishtedar)';

export const RELATION_WITH_HEAD_OPTIONS: RelationWithHead[] = [
  'Self - Head (Mukhiya / Swayam)',
  'Husband (Pati)',
  'Wife (Patni)',
  'Son (Putra / Beta)',
  'Daughter (Putri / Beti)',
  'Father (Pita)',
  'Mother (Mata)',
  'Daughter-in-law (Bahu / Putravadhu)',
  'Son-in-law (Damad)',
  'Father-in-law (Sasur)',
  'Mother-in-law (Saas)',
  'Brother (Bhai)',
  'Sister (Behen)',
  'Brother-in-law (Devar / Jeth / Sala / Jija)',
  'Sister-in-law (Bhabhi / Nanad / Sali)',
  'Grandson (Pota / Nati)',
  'Granddaughter (Poti / Natin)',
  'Grandfather (Dada / Nana)',
  'Grandmother (Dadi / Nani)',
  'Uncle (Chacha / Tau / Mama / Fufa)',
  'Aunty (Chachi / Tai / Mami / Bua)',
  'Nephew (Bhatija / Bhanja)',
  'Niece (Bhatiji / Bhanji)',
  'Other Relative (Anya Rishtedar)',
];

const LEGACY_RELATION_MAP: Record<string, RelationWithHead> = {
  'self / head': 'Self - Head (Mukhiya / Swayam)',
  spouse: 'Wife (Patni)',
  son: 'Son (Putra / Beta)',
  daughter: 'Daughter (Putri / Beti)',
  father: 'Father (Pita)',
  mother: 'Mother (Mata)',
  brother: 'Brother (Bhai)',
  sister: 'Sister (Behen)',
  'daughter-in-law': 'Daughter-in-law (Bahu / Putravadhu)',
  grandchild: 'Grandson (Pota / Nati)',
  other: 'Other Relative (Anya Rishtedar)',
};

export function isSelfHeadRelation(val?: string | null): boolean {
  const clean = String(val || '').trim().toLowerCase();
  return (
    clean === SELF_HEAD_RELATION_VALUE.toLowerCase() ||
    clean === 'self / head'
  );
}

export function normalizeLegacyRelationOption(
  val?: string | null,
  fallbackIsHead = false
): string {
  const clean = String(val || '').trim();
  if (!clean) {
    return fallbackIsHead ? SELF_HEAD_RELATION_VALUE : DEFAULT_OTHER_RELATION_VALUE;
  }
  const exact = RELATION_WITH_HEAD_OPTIONS.find(
    (opt) => opt.toLowerCase() === clean.toLowerCase()
  );
  if (exact) return exact;
  return LEGACY_RELATION_MAP[clean.toLowerCase()] || clean;
}

export const EDUCATION_OPTIONS: string[] = [
  'Non-Literate / Illiterate',
  'Literate (No Formal Schooling)',
  'Primary (Class 1–5)',
  'Middle (Class 6–8)',
  'High School (Class 9–10)',
  'Higher Secondary (Class 11–12)',
  'ITI / Diploma / Vocational',
  'Graduate',
  'Post-Graduate & Above',
  'Other',
];

export const OCCUPATION_OPTIONS: string[] = [
  'Farmer / Cultivator',
  'Agricultural Labourer',
  'Animal Husbandry / Dairy',
  'Fisheries / Allied Sector',
  'Daily Wage / Non-Agri Labour',
  'Self-Employed / Small Business',
  'Artisan / Skilled Worker',
  'Salaried (Private / Govt)',
  'Homemaker',
  'Student',
  'Senior Citizen / Retired',
  'Other',
];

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
 * Resolves the Family Unique ID for any beneficiary (including legacy records).
 * - Uses explicit `familyUniqueId` if set.
 * - Extracts `STATE-DIST-BLOCK-VILLAGE-F0001` from `STATE-DIST-BLOCK-VILLAGE-F0001-01`.
 * - Converts legacy `STATE-DIST-BLOCK-VILLAGE-0001` -> `STATE-DIST-BLOCK-VILLAGE-F0001`.
 */
export function resolveBeneficiaryFamilyUniqueId(b: {
  familyUniqueId?: string | null;
  uniqueId?: string | null;
}): string {
  const explicit = String(b.familyUniqueId || '').trim().toUpperCase();
  if (explicit) return explicit;

  const uid = String(b.uniqueId || '').trim().toUpperCase();
  if (!uid) return '';

  if (FAMILY_MEMBER_UNIQUE_ID_REGEX.test(uid)) {
    const parts = uid.split('-');
    return parts.slice(0, 5).join('-');
  }
  if (LEGACY_BENEFICIARY_UNIQUE_ID_REGEX.test(uid)) {
    const parts = uid.split('-');
    return `${parts.slice(0, 4).join('-')}-F${parts[4]}`;
  }
  return uid;
}

/**
 * Returns compact short Member Code (e.g. `F0001-01`) for UI badges when available,
 * falling back to full Unique ID for legacy records.
 */
export function formatShortMemberCode(uniqueId: string | null | undefined): string {
  const clean = String(uniqueId || '').trim().toUpperCase();
  if (!clean) return '';
  if (FAMILY_MEMBER_UNIQUE_ID_REGEX.test(clean)) {
    const parts = clean.split('-');
    return `${parts[4]}-${parts[5]}`;
  }
  return clean;
}

/**
 * Computes the next sequential `STATE-DIST-BLOCK-VILLAGE-F0001` Family Unique ID
 * based on existing beneficiaries matching the same geographic prefix.
 */
export function computeNextFamilyUniqueId(
  beneficiaries: Array<Pick<Beneficiary, 'id' | 'uniqueId' | 'familyUniqueId'>>,
  geo: BeneficiaryGeoCombinationInput,
  excludeIds?: string[] | null
): string {
  const prefix = buildCombinationUniqueIdPrefix(geo);
  if (!prefix) return '';

  const excludeSet = new Set(excludeIds || []);
  const upperFamilyPrefix = `${prefix.toUpperCase()}-F`;
  const upperLegacyPrefix = `${prefix.toUpperCase()}-`;
  const existingFamilies = new Set<string>();
  let maxSerial = 0;

  for (const b of beneficiaries) {
    if (excludeSet.has(b.id)) continue;
    const resolvedFam = resolveBeneficiaryFamilyUniqueId(b);
    if (resolvedFam) {
      existingFamilies.add(resolvedFam);
      if (resolvedFam.startsWith(upperFamilyPrefix)) {
        const suffix = resolvedFam.slice(upperFamilyPrefix.length);
        if (/^\d+$/.test(suffix)) {
          const n = parseInt(suffix, 10);
          if (Number.isFinite(n) && n > maxSerial) maxSerial = n;
        }
      }
    }

    const rawUid = String(b.uniqueId || '').trim().toUpperCase();
    if (rawUid.startsWith(upperLegacyPrefix)) {
      const rest = rawUid.slice(upperLegacyPrefix.length);
      if (/^\d+$/.test(rest)) {
        const n = parseInt(rest, 10);
        if (Number.isFinite(n) && n > maxSerial) maxSerial = n;
      } else if (/^F\d+-\d+$/.test(rest)) {
        const famNum = parseInt(rest.split('-')[0].slice(1), 10);
        if (Number.isFinite(famNum) && famNum > maxSerial) maxSerial = famNum;
      }
    }
  }

  let nextNum = maxSerial + 1;
  let candidate = `${upperFamilyPrefix}${String(nextNum).padStart(4, '0')}`;
  while (existingFamilies.has(candidate)) {
    nextNum += 1;
    candidate = `${upperFamilyPrefix}${String(nextNum).padStart(4, '0')}`;
  }
  return candidate;
}

/**
 * Computes the next sequential Member / Beneficiary Unique ID linked to a Family Unique ID:
 * e.g., `STATE-DIST-BLOCK-VILLAGE-F0001-01`, `-02`, `-03`.
 */
export function computeNextMemberUniqueId(
  beneficiaries: Array<Pick<Beneficiary, 'id' | 'uniqueId' | 'familyUniqueId'>>,
  familyUniqueId: string,
  excludeId?: string | null,
  reservedUniqueIds?: string[] | null
): string {
  const cleanFamily = String(familyUniqueId || '').trim().toUpperCase();
  if (!cleanFamily) return '';

  const memberPrefix = `${cleanFamily}-`;
  const existingIds = new Set<string>();
  let maxMemberSerial = 0;
  let existingFamilyCount = 0;

  for (const b of beneficiaries) {
    if (excludeId && b.id === excludeId) continue;
    const uid = String(b.uniqueId || '').trim().toUpperCase();
    if (uid) existingIds.add(uid);

    const resolvedFam = resolveBeneficiaryFamilyUniqueId(b);
    if (resolvedFam === cleanFamily) {
      existingFamilyCount += 1;
    }

    if (uid.startsWith(memberPrefix)) {
      const suffix = uid.slice(memberPrefix.length);
      if (/^\d+$/.test(suffix)) {
        const n = parseInt(suffix, 10);
        if (Number.isFinite(n) && n > maxMemberSerial) {
          maxMemberSerial = n;
        }
      }
    }
  }

  for (const r of reservedUniqueIds || []) {
    const uid = String(r || '').trim().toUpperCase();
    if (!uid) continue;
    existingIds.add(uid);
    if (uid.startsWith(memberPrefix)) {
      const suffix = uid.slice(memberPrefix.length);
      if (/^\d+$/.test(suffix)) {
        const n = parseInt(suffix, 10);
        if (Number.isFinite(n) && n > maxMemberSerial) {
          maxMemberSerial = n;
        }
      }
    }
  }

  // If a legacy family already has 1+ member(s) without "-01" suffix, start new member at "-02"
  let nextSerial =
    maxMemberSerial > 0 ? maxMemberSerial + 1 : existingFamilyCount > 0 ? existingFamilyCount + 1 : 1;
  let candidate = `${memberPrefix}${String(nextSerial).padStart(2, '0')}`;
  while (existingIds.has(candidate)) {
    nextSerial += 1;
    candidate = `${memberPrefix}${String(nextSerial).padStart(2, '0')}`;
  }
  return candidate;
}

/**
 * Legacy-compatible helper: computes next Head Member Unique ID (`STATE-DIST-BLOCK-VILLAGE-F0001-01`).
 */
export function computeNextCombinationUniqueId(
  beneficiaries: Beneficiary[],
  geo: BeneficiaryGeoCombinationInput,
  excludeId?: string | null
): string {
  const famId = computeNextFamilyUniqueId(beneficiaries, geo, excludeId ? [excludeId] : null);
  if (!famId) return '';
  return computeNextMemberUniqueId(beneficiaries, famId, excludeId);
}

/**
 * Validates that a Family Unique ID strictly matches `STATE-DIST-BLOCK-VILLAGE-F0001`.
 */
export function validateFamilyUniqueId(
  familyUniqueId: string,
  geo: BeneficiaryGeoCombinationInput
): string | null {
  const missing = getMissingGeoFieldsForUniqueId(geo);
  if (missing.length > 0) {
    return `Please select ${missing.join(', ')} to generate a valid Family Unique ID (State-District-Block-Village-F0001).`;
  }
  const normalized = String(familyUniqueId || '').trim().toUpperCase();
  const expectedPrefix = buildCombinationUniqueIdPrefix(geo);
  if (!expectedPrefix) {
    return 'Unable to build State-District-Block-Village Family Unique ID prefix.';
  }
  if (!FAMILY_UNIQUE_ID_REGEX.test(normalized)) {
    return `Family Unique ID must follow the format ${expectedPrefix}-F0001.`;
  }
  const actualPrefix = normalized.split('-').slice(0, 4).join('-');
  if (actualPrefix !== expectedPrefix) {
    return `Family Unique ID prefix (${actualPrefix}) does not match selected State-District-Block-Village (${expectedPrefix}).`;
  }
  return null;
}

/**
 * Validates that a Member / Beneficiary Unique ID strictly matches either:
 * - New family-linked format: `STATE-DIST-BLOCK-VILLAGE-F0001-01`
 * - Legacy format: `STATE-DIST-BLOCK-VILLAGE-0001`
 */
export function validateBeneficiaryCombinationUniqueId(
  uniqueId: string,
  geo: BeneficiaryGeoCombinationInput,
  familyUniqueId?: string | null
): string | null {
  const missing = getMissingGeoFieldsForUniqueId(geo);
  if (missing.length > 0) {
    return `Please select ${missing.join(', ')} to generate a valid Unique ID (State-District-Block-Village-F0001-01).`;
  }

  const normalized = String(uniqueId || '').trim().toUpperCase();
  const expectedPrefix = buildCombinationUniqueIdPrefix(geo);
  if (!expectedPrefix) {
    return 'Unable to build State-District-Block-Village Unique ID prefix.';
  }

  const isFamilyMemberFormat = FAMILY_MEMBER_UNIQUE_ID_REGEX.test(normalized);
  const isLegacyFormat = LEGACY_BENEFICIARY_UNIQUE_ID_REGEX.test(normalized);

  if (!isFamilyMemberFormat && !isLegacyFormat) {
    return `Unique ID must follow the format ${expectedPrefix}-F0001-01.`;
  }

  const parts = normalized.split('-');
  const actualPrefix = parts.slice(0, 4).join('-');
  if (actualPrefix !== expectedPrefix) {
    return `Unique ID prefix (${actualPrefix}) does not match selected State-District-Block-Village (${expectedPrefix}).`;
  }

  if (isFamilyMemberFormat) {
    const famPart = parts.slice(0, 5).join('-');
    const memberPart = parts[5] || '';
    const memberNum = parseInt(memberPart, 10);
    if (familyUniqueId && famPart !== familyUniqueId.trim().toUpperCase()) {
      return `Member Unique ID (${normalized}) must belong to Family Unique ID ${familyUniqueId.trim().toUpperCase()}.`;
    }
    if (!/^\d{2,}$/.test(memberPart) || !Number.isFinite(memberNum) || memberNum < 1) {
      return `Member Unique ID sequence must be a 2-digit serial starting from 01 (e.g. ${famPart}-01).`;
    }
    return null;
  }

  const serialPart = parts[4] || '';
  const serialNum = parseInt(serialPart, 10);
  if (!/^\d{4,}$/.test(serialPart) || !Number.isFinite(serialNum) || serialNum < 1) {
    return `Unique ID sequence must be a 4-digit serial starting from 0001 (e.g. ${expectedPrefix}-0001).`;
  }

  return null;
}

export function computeAgeFromDobText(dob: string | null | undefined): string {
  const clean = String(dob || '').trim();
  if (!clean) return '';
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const birth = new Date(year, month - 1, day);
  if (Number.isNaN(birth.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? String(age) : '';
}

export function computeDobFromAgeText(ageInput: string | null | undefined): string {
  const clean = String(ageInput || '').replace(/\D/g, '').trim();
  if (!clean) return '';
  const ageNum = Number(clean);
  if (!Number.isFinite(ageNum) || ageNum < 0 || ageNum > 130) return '';
  const today = new Date();
  const birthYear = today.getFullYear() - Math.floor(ageNum);
  return `${birthYear}-01-01`;
}
