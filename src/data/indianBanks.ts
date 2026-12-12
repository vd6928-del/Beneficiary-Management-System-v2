/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface IndianBankRule {
  name: string;
  category: 'Public Sector' | 'Private Sector' | 'Small Finance' | 'Payments Bank' | 'Regional Rural / Cooperative' | 'Other';
  minLength: number;
  maxLength: number;
  ifscPrefixes?: string[];
}

export const PAN_VERIFICATION_STATUS_OPTIONS = [
  'Pending',
  'Verified / Active',
  'Invalid / Inactive',
  'Name Mismatch',
] as const;

export type PanVerificationStatusOption = (typeof PAN_VERIFICATION_STATUS_OPTIONS)[number];

export const INDIAN_BANKS: readonly IndianBankRule[] = [
  // Public Sector Banks
  { name: 'State Bank of India (SBI)', category: 'Public Sector', minLength: 11, maxLength: 11, ifscPrefixes: ['SBIN'] },
  { name: 'Punjab National Bank (PNB)', category: 'Public Sector', minLength: 16, maxLength: 16, ifscPrefixes: ['PUNB'] },
  { name: 'Bank of Baroda (BoB)', category: 'Public Sector', minLength: 14, maxLength: 14, ifscPrefixes: ['BARB'] },
  { name: 'Canara Bank', category: 'Public Sector', minLength: 13, maxLength: 13, ifscPrefixes: ['CNRB'] },
  { name: 'Union Bank of India', category: 'Public Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['UBIN'] },
  { name: 'Bank of India (BoI)', category: 'Public Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['BKID'] },
  { name: 'Indian Bank', category: 'Public Sector', minLength: 9, maxLength: 17, ifscPrefixes: ['IDIB'] },
  { name: 'Central Bank of India', category: 'Public Sector', minLength: 10, maxLength: 10, ifscPrefixes: ['CBIN'] },
  { name: 'Indian Overseas Bank (IOB)', category: 'Public Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['IOBA'] },
  { name: 'UCO Bank', category: 'Public Sector', minLength: 14, maxLength: 14, ifscPrefixes: ['UCBA'] },
  { name: 'Bank of Maharashtra', category: 'Public Sector', minLength: 11, maxLength: 11, ifscPrefixes: ['MAHB'] },
  { name: 'Punjab & Sind Bank', category: 'Public Sector', minLength: 14, maxLength: 14, ifscPrefixes: ['PSIB'] },

  // Private Sector Banks
  { name: 'HDFC Bank', category: 'Private Sector', minLength: 14, maxLength: 14, ifscPrefixes: ['HDFC'] },
  { name: 'ICICI Bank', category: 'Private Sector', minLength: 12, maxLength: 12, ifscPrefixes: ['ICIC'] },
  { name: 'Axis Bank', category: 'Private Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['UTIB'] },
  { name: 'Kotak Mahindra Bank', category: 'Private Sector', minLength: 10, maxLength: 10, ifscPrefixes: ['KKBK'] },
  { name: 'IndusInd Bank', category: 'Private Sector', minLength: 12, maxLength: 12, ifscPrefixes: ['INDB'] },
  { name: 'Yes Bank', category: 'Private Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['YESB'] },
  { name: 'IDFC FIRST Bank', category: 'Private Sector', minLength: 11, maxLength: 11, ifscPrefixes: ['IDFB'] },
  { name: 'IDBI Bank', category: 'Private Sector', minLength: 12, maxLength: 16, ifscPrefixes: ['IBKL'] },
  { name: 'Federal Bank', category: 'Private Sector', minLength: 14, maxLength: 14, ifscPrefixes: ['FDRL'] },
  { name: 'Bandhan Bank', category: 'Private Sector', minLength: 14, maxLength: 14, ifscPrefixes: ['BDBL'] },
  { name: 'RBL Bank', category: 'Private Sector', minLength: 12, maxLength: 12, ifscPrefixes: ['RATN'] },
  { name: 'South Indian Bank', category: 'Private Sector', minLength: 16, maxLength: 16, ifscPrefixes: ['SIBL'] },
  { name: 'Karur Vysya Bank', category: 'Private Sector', minLength: 16, maxLength: 16, ifscPrefixes: ['KVBL'] },
  { name: 'City Union Bank', category: 'Private Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['CIUB'] },
  { name: 'Karnataka Bank', category: 'Private Sector', minLength: 16, maxLength: 16, ifscPrefixes: ['KARB'] },
  { name: 'Jammu & Kashmir Bank', category: 'Private Sector', minLength: 16, maxLength: 16, ifscPrefixes: ['JAKA'] },
  { name: 'Tamilnad Mercantile Bank', category: 'Private Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['TMBL'] },
  { name: 'DCB Bank', category: 'Private Sector', minLength: 14, maxLength: 14, ifscPrefixes: ['DCBL'] },
  { name: 'CSB Bank', category: 'Private Sector', minLength: 18, maxLength: 18, ifscPrefixes: ['CSBK'] },
  { name: 'Dhanlaxmi Bank', category: 'Private Sector', minLength: 15, maxLength: 15, ifscPrefixes: ['DLXB'] },

  // Small Finance Banks
  { name: 'AU Small Finance Bank', category: 'Small Finance', minLength: 16, maxLength: 16, ifscPrefixes: ['AUBL'] },
  { name: 'Equitas Small Finance Bank', category: 'Small Finance', minLength: 12, maxLength: 12, ifscPrefixes: ['ESFB'] },
  { name: 'Ujjivan Small Finance Bank', category: 'Small Finance', minLength: 16, maxLength: 16, ifscPrefixes: ['UJVN'] },
  { name: 'Jana Small Finance Bank', category: 'Small Finance', minLength: 16, maxLength: 16, ifscPrefixes: ['JSFB'] },
  { name: 'ESAF Small Finance Bank', category: 'Small Finance', minLength: 14, maxLength: 14, ifscPrefixes: ['ESMF'] },
  { name: 'Suryoday Small Finance Bank', category: 'Small Finance', minLength: 14, maxLength: 14, ifscPrefixes: ['SURY'] },
  { name: 'Utkarsh Small Finance Bank', category: 'Small Finance', minLength: 16, maxLength: 16, ifscPrefixes: ['UTKS'] },

  // Payments Banks
  { name: 'India Post Payments Bank (IPPB)', category: 'Payments Bank', minLength: 12, maxLength: 12, ifscPrefixes: ['IPOS'] },
  { name: 'Airtel Payments Bank', category: 'Payments Bank', minLength: 10, maxLength: 10, ifscPrefixes: ['AIRP'] },
  { name: 'Fino Payments Bank', category: 'Payments Bank', minLength: 11, maxLength: 11, ifscPrefixes: ['FINO'] },
  { name: 'Paytm Payments Bank', category: 'Payments Bank', minLength: 12, maxLength: 12, ifscPrefixes: ['PYTM'] },
  { name: 'Jio Payments Bank', category: 'Payments Bank', minLength: 12, maxLength: 12, ifscPrefixes: ['JIOP'] },

  // Regional Rural & Cooperative Banks
  { name: 'Madhya Pradesh Gramin Bank (MPGB)', category: 'Regional Rural / Cooperative', minLength: 11, maxLength: 14, ifscPrefixes: ['MPGB', 'BKID'] },
  { name: 'Madhyanchal Gramin Bank', category: 'Regional Rural / Cooperative', minLength: 11, maxLength: 14, ifscPrefixes: ['SBIN'] },
  { name: 'Chhattisgarh Rajya Gramin Bank', category: 'Regional Rural / Cooperative', minLength: 11, maxLength: 14, ifscPrefixes: ['SBIN'] },
  { name: 'Maharashtra Gramin Bank', category: 'Regional Rural / Cooperative', minLength: 11, maxLength: 14, ifscPrefixes: ['MAHG'] },
  { name: 'Baroda UP Bank', category: 'Regional Rural / Cooperative', minLength: 14, maxLength: 14, ifscPrefixes: ['BARB'] },
  { name: 'Aryavart Bank', category: 'Regional Rural / Cooperative', minLength: 15, maxLength: 15, ifscPrefixes: ['BKID'] },
  { name: 'Rajasthan Marudhara Gramin Bank', category: 'Regional Rural / Cooperative', minLength: 11, maxLength: 14, ifscPrefixes: ['RMGB'] },
  { name: 'District Central Cooperative Bank (DCCB / Apex Bank)', category: 'Regional Rural / Cooperative', minLength: 9, maxLength: 16 },
  { name: 'State Cooperative Bank', category: 'Regional Rural / Cooperative', minLength: 9, maxLength: 18 },

  // Fallback
  { name: 'Other Bank', category: 'Other', minLength: 9, maxLength: 18 },
] as const;

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function getBankRuleByName(bankName: string): IndianBankRule {
  const clean = (bankName || '').trim().toLowerCase();
  const matched = INDIAN_BANKS.find((b) => b.name.toLowerCase() === clean);
  if (matched) return matched;
  return {
    name: bankName || 'Other Bank',
    category: 'Other',
    minLength: 9,
    maxLength: 18,
  };
}

export function formatBankAccountLengthRule(rule: IndianBankRule): string {
  return rule.minLength === rule.maxLength
    ? `${rule.minLength} digits`
    : `${rule.minLength}–${rule.maxLength} digits`;
}

export function validateAccountNumberForBank(
  accountNumber: string,
  bankName: string
): { valid: boolean; error?: string; rule: IndianBankRule; digits: string } {
  const rule = getBankRuleByName(bankName);
  const digits = String(accountNumber || '').replace(/\D/g, '');
  if (!digits) {
    return { valid: false, error: 'Account number is required.', rule, digits };
  }
  if (!/^\d+$/.test(accountNumber.trim())) {
    return {
      valid: false,
      error: 'Account number must contain digits (0–9) only.',
      rule,
      digits,
    };
  }
  if (digits.length < rule.minLength || digits.length > rule.maxLength) {
    const expected = formatBankAccountLengthRule(rule);
    return {
      valid: false,
      error: `${rule.name} requires ${expected} (currently ${digits.length} digit${digits.length === 1 ? '' : 's'}).`,
      rule,
      digits,
    };
  }
  return { valid: true, rule, digits };
}
