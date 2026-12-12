/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const VENDOR_TYPE_OPTIONS = [
  'Supplier',
  'Contractor',
  'Service Provider',
  'Consultant / Advisor',
  'Manufacturer',
  'Distributor / Dealer / Stockist',
  'Job Worker',
  'Transporter',
  'Logistics Provider',
  'Technician',
  'Repair & Maintenance Vendor',
  'Trainer / Resource Person / Facilitator',
  'Event / Venue / Catering Vendor',
  'Printer / Stationery Vendor',
  'Utility / Statutory / Govt. Agency',
  'Other',
] as const;

export const VENDOR_CONSTITUTION_OPTIONS = [
  'Individual',
  'Proprietorship',
  'Partnership',
  'LLP',
  'Private Limited',
  'SHG',
  'FPO',
  'Cooperative',
  'NGO',
  'Trust',
] as const;

export const GST_REGISTRATION_STATUS_OPTIONS = [
  'Registered (Regular)',
  'Composition',
  'Unregistered',
  'UIN Holder',
  'Exempt',
] as const;

export const TDS_APPLICABLE_OPTIONS = ['Yes', 'No'] as const;

export const COMMON_TDS_SECTION_RATES = [
  '194C - 1% (Individual / HUF Contractor)',
  '194C - 2% (Company / Firm Contractor)',
  '194J - 2% (Technical Services / Call Centre)',
  '194J - 10% (Professional / Consultancy Services)',
  '194I(a) - 2% (Rent: Plant / Machinery / Equipment)',
  '194I(b) - 10% (Rent: Land / Building / Furniture)',
  '194H - 5% (Commission / Brokerage)',
  '194Q - 0.1% (Purchase of Goods > ₹50 Lakh)',
  '194A - 10% (Interest other than Securities)',
  'Nil / Lower Deduction Certificate (Sec 197)',
] as const;

export const MSME_ENTERPRISE_TYPE_OPTIONS = [
  'Micro',
  'Small',
  'Medium',
  'Not Applicable',
] as const;

export const MSME_MAJOR_ACTIVITY_OPTIONS = [
  'Manufacturing',
  'Services',
  'Trading',
  'Not Applicable',
] as const;

export const VENDOR_ACCOUNT_TYPE_OPTIONS = ['Savings', 'Current', 'OD-CC'] as const;

export const VENDOR_STATUS_OPTIONS = ['Active', 'Inactive', 'Blacklisted'] as const;

export type VendorTypeOption = (typeof VENDOR_TYPE_OPTIONS)[number];
export type VendorConstitutionOption = (typeof VENDOR_CONSTITUTION_OPTIONS)[number];
export type GstRegistrationStatusOption = (typeof GST_REGISTRATION_STATUS_OPTIONS)[number];
export type TdsApplicableOption = (typeof TDS_APPLICABLE_OPTIONS)[number];
export type MsmeEnterpriseTypeOption = (typeof MSME_ENTERPRISE_TYPE_OPTIONS)[number];
export type MsmeMajorActivityOption = (typeof MSME_MAJOR_ACTIVITY_OPTIONS)[number];
export type VendorAccountTypeOption = (typeof VENDOR_ACCOUNT_TYPE_OPTIONS)[number];
export type VendorStatusOption = (typeof VENDOR_STATUS_OPTIONS)[number];

/**
 * GSTIN / UIN rules:
 * - Registered (Regular), Composition, UIN Holder -> Mandatory 15-character GSTIN / UIN
 * - Unregistered, Exempt -> Disabled / Optional
 */
export function isGstinMandatoryForStatus(status: string): boolean {
  return (
    status === 'Registered (Regular)' ||
    status === 'Composition' ||
    status === 'UIN Holder'
  );
}

export function isGstinDisabledForStatus(status: string): boolean {
  return status === 'Unregistered' || status === 'Exempt';
}

// Official 15-character GSTIN format (Regular / Composition)
export const GSTIN_STRICT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
// Official 15-character UIN format (Embassy / UN bodies / notified agencies)
export const UIN_15_REGEX = /^[0-9]{2}[A-Z0-9]{13}$/;
export const PIN_CODE_REGEX = /^[0-9]{6}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateGstinForStatus(
  gstinRaw: string,
  status: string
): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = String(gstinRaw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 15);

  if (isGstinDisabledForStatus(status)) {
    return { valid: true, cleaned: '' };
  }

  if (isGstinMandatoryForStatus(status)) {
    if (!cleaned) {
      return {
        valid: false,
        cleaned,
        error: `GSTIN / UIN (15 characters) is mandatory when GST Registration Status is "${status}".`,
      };
    }
    if (cleaned.length !== 15) {
      return {
        valid: false,
        cleaned,
        error: `GSTIN / UIN must be exactly 15 characters (currently ${cleaned.length}/15).`,
      };
    }
    if (status === 'UIN Holder') {
      if (!UIN_15_REGEX.test(cleaned)) {
        return {
          valid: false,
          cleaned,
          error: 'UIN must be 15 uppercase alphanumeric characters starting with 2-digit State Code.',
        };
      }
      return { valid: true, cleaned };
    }
    if (!GSTIN_STRICT_REGEX.test(cleaned)) {
      return {
        valid: false,
        cleaned,
        error: 'GSTIN format invalid (expected 15 chars, e.g., 23ABCDE1234F1Z5).',
      };
    }
    return { valid: true, cleaned };
  }

  return { valid: true, cleaned };
}

export const INDIAN_STATE_CODES: Record<string, string> = {
  'andhra pradesh': 'AP',
  'arunachal pradesh': 'AR',
  assam: 'AS',
  bihar: 'BR',
  chhattisgarh: 'CG',
  goa: 'GA',
  gujarat: 'GJ',
  haryana: 'HR',
  'himachal pradesh': 'HP',
  jharkhand: 'JH',
  karnataka: 'KA',
  kerala: 'KL',
  'madhya pradesh': 'MP',
  maharashtra: 'MH',
  manipur: 'MN',
  meghalaya: 'ML',
  mizoram: 'MZ',
  nagaland: 'NL',
  odisha: 'OD',
  punjab: 'PB',
  rajasthan: 'RJ',
  sikkim: 'SK',
  'tamil nadu': 'TN',
  telangana: 'TS',
  tripura: 'TR',
  'uttar pradesh': 'UP',
  uttarakhand: 'UK',
  'west bengal': 'WB',
  'andaman and nicobar islands': 'AN',
  chandigarh: 'CH',
  'dadra and nagar haveli and daman and diu': 'DN',
  delhi: 'DL',
  'jammu and kashmir': 'JK',
  ladakh: 'LA',
  lakshadweep: 'LD',
  puducherry: 'PY',
};

export function resolveIndianStateCode(stateName: string): string {
  const clean = String(stateName || '').trim().toLowerCase();
  if (!clean) return 'IN';
  if (INDIAN_STATE_CODES[clean]) return INDIAN_STATE_CODES[clean];
  const letters = clean.replace(/[^a-z]/g, '').toUpperCase();
  return (letters.slice(0, 2) || 'IN').padEnd(2, 'X');
}

export function resolveVendorNameCode(vendorName: string): string {
  const words = String(vendorName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const joinedLetters = words.join('').replace(/[^A-Z]/g, '');
  if (joinedLetters.length >= 3) {
    return joinedLetters.slice(0, 3);
  }
  const alnum = words.join('').replace(/[^A-Z0-9]/g, '');
  if (alnum.length >= 3) {
    return alnum.slice(0, 3);
  }
  return (alnum || 'VND').padEnd(3, 'X');
}

const ALNUM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a 6-character uppercase alphanumeric token (guaranteed mix of letters & digits).
 */
export function generateVendorAlnumToken6(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [
    pick(letters),
    pick(digits),
    pick(ALNUM_CHARS),
    pick(ALNUM_CHARS),
    pick(ALNUM_CHARS),
    pick(ALNUM_CHARS),
  ];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

/**
 * Combines VND prefix + State 2-letter code + Vendor Name 3-letter code + 6-char alphanumeric token.
 * Example: VND-MP-SHA-K7M9P2
 */
export function buildVendorUniqueId(
  vendorName: string,
  stateName: string,
  token6?: string
): string {
  const stCode = resolveIndianStateCode(stateName);
  const nameCode = resolveVendorNameCode(vendorName);
  const cleanToken = String(token6 || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const finalToken = cleanToken.length === 6 ? cleanToken : generateVendorAlnumToken6();
  return `VND-${stCode}-${nameCode}-${finalToken}`;
}
