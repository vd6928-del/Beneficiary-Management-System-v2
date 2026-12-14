/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Beneficiary,
  Form1CRAActivity,
  Form2TrainingMeeting,
  Form3HealthNutrition,
  Form4Convergence,
  Form5SprinklerActivity,
  VillageType
} from './types';

// Helper to generate IDs
export const generateId = () => Math.random().toString(36).substring(2, 11).toUpperCase();

// Seed data
export const SEED_BENEFICIARIES: Beneficiary[] = [
  {
    id: 'B001',
    uniqueId: 'BEN-SUK-001',
    name: 'Ramesh Kumar Patel',
    fatherHusbandName: 'Harkesh Patel',
    gender: 'Male',
    village: 'Sukhram',
    cluster: 'Cluster-A',
    gramPanchayat: 'Sukhram GP',
    samagraId: '102938475',
    mobileNo: '9876543210',
    hamletTola: 'Patel Tola',
    headOfHH: 'Yes',
    createdAt: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'B002',
    uniqueId: 'BEN-GHU-002',
    name: 'Sushila Devi',
    fatherHusbandName: 'Sanjay Kumar',
    gender: 'Female',
    village: 'Ghughri',
    cluster: 'Cluster-A',
    gramPanchayat: 'Ghughri GP',
    samagraId: '192837465',
    mobileNo: '9123456789',
    hamletTola: 'Ghughri Kalan',
    headOfHH: 'No',
    createdAt: new Date(Date.now() - 28 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'B003',
    uniqueId: 'BEN-MAL-003',
    name: 'Manoj Singh Yadav',
    fatherHusbandName: 'Ramnath Yadav',
    gender: 'Male',
    village: 'Maldha',
    cluster: 'Cluster-B',
    gramPanchayat: 'Maldha GP',
    samagraId: '201938475',
    mobileNo: '9988776655',
    hamletTola: 'Yadav Basti',
    headOfHH: 'Yes',
    createdAt: new Date(Date.now() - 25 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'B004',
    uniqueId: 'BEN-BAN-004',
    name: 'Kamla Bai Markam',
    fatherHusbandName: 'Raju Singh Markam',
    gender: 'Female',
    village: 'Banar',
    cluster: 'Cluster-B',
    gramPanchayat: 'Banar GP',
    samagraId: '394857612',
    mobileNo: '8877665544',
    hamletTola: 'Adivasi Tola',
    headOfHH: 'No',
    createdAt: new Date(Date.now() - 20 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'B005',
    uniqueId: 'BEN-MAJ-005',
    name: 'Rajendra Prasad Dwivedi',
    fatherHusbandName: 'Hari Prasad Dwivedi',
    gender: 'Male',
    village: 'Majhgoan',
    cluster: 'Cluster-C',
    gramPanchayat: 'Majhgoan GP',
    samagraId: '485761239',
    mobileNo: '7766554433',
    hamletTola: 'Brahmin Mohalla',
    headOfHH: 'Yes',
    createdAt: new Date(Date.now() - 15 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'B006',
    uniqueId: 'BEN-GAD-006',
    name: 'Anita Tekam',
    fatherHusbandName: 'Shivpal Tekam',
    gender: 'Female',
    village: 'Gadadeori',
    cluster: 'Cluster-C',
    gramPanchayat: 'Gadadeori GP',
    samagraId: '576123948',
    mobileNo: '6655443322',
    hamletTola: 'Panchayat Tola',
    headOfHH: 'Yes',
    createdAt: new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'B007',
    uniqueId: 'BEN-JEO-007',
    name: 'Vijay Vishwakarma',
    fatherHusbandName: 'Phoolchand Vishwakarma',
    gender: 'Male',
    village: 'Jeora',
    cluster: 'Cluster-D',
    gramPanchayat: 'Jeora GP',
    samagraId: '612394857',
    mobileNo: '9564738291',
    hamletTola: 'Vishwakarma Ward',
    headOfHH: 'Yes',
    createdAt: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'B008',
    uniqueId: 'BEN-BHA-008',
    name: 'Sunita Gond',
    fatherHusbandName: 'Dinesh Gond',
    gender: 'Female',
    village: 'Bhaiswahi',
    cluster: 'Cluster-D',
    gramPanchayat: 'Bhaiswahi GP',
    samagraId: '723948561',
    mobileNo: '8473920192',
    hamletTola: 'Tola No. 2',
    headOfHH: 'No',
    createdAt: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString()
  }
];

export const SEED_CRA_ACTIVITIES: Form1CRAActivity[] = [
  {
    id: 'CRA-001',
    cluster: 'Cluster-A',
    village: 'Sukhram',
    uniqueId: 'BEN-SUK-001',
    nameOfFarmer: 'Ramesh Kumar Patel',
    fatherHusbandName: 'Harkesh Patel',
    gender: 'Male',
    beneficiaryType: 'Direct',
    year: '2025-26',
    season: 'Rabi',
    theme: 'Climate Resilient Agriculture',
    activityName: 'Zero Tillage Wheat Sowing',
    unit1Name: 'Area Covered (Acre)',
    unit1Value: 2.5,
    unit2Name: 'Seed Quantity (Kg)',
    unit2Value: 100,
    unit3Name: 'Yield Increase (%)',
    unit3Value: 15,
    remark: 'Excellent germination observed. Low weed density.',
    createdAt: new Date(Date.now() - 20 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'CRA-002',
    cluster: 'Cluster-A',
    village: 'Ghughri',
    uniqueId: 'BEN-GHU-002',
    nameOfFarmer: 'Sushila Devi',
    fatherHusbandName: 'Sanjay Kumar',
    gender: 'Female',
    beneficiaryType: 'Direct',
    year: '2025-26',
    season: 'Kharif',
    theme: 'Water Harvesting',
    activityName: 'Ridge and Furrow Land Configuration',
    unit1Name: 'Area Covered (Acre)',
    unit1Value: 1.5,
    unit2Name: 'Cost Savings (INR)',
    unit2Value: 3500,
    unit3Name: 'Water Saved (Hours)',
    unit3Value: 12,
    remark: 'Helped sustain crop during dry spell of August.',
    createdAt: new Date(Date.now() - 15 * 24 * 3600 * 1000).toISOString()
  }
];

export const SEED_TRAININGS: Form2TrainingMeeting[] = [
  {
    id: 'TR-001',
    meetingId: 'KM2405',
    cluster: 'Cluster-A',
    gramPanchayat: 'Sukhram GP',
    village: 'Sukhram',
    uniqueId: 'BEN-SUK-001',
    nameOfParticipant: 'Ramesh Kumar Patel',
    fatherHusbandName: 'Harkesh Patel',
    gender: 'Male',
    mobileNo: '9876543210',
    participants: [
      {
        uniqueId: 'BEN-SUK-001',
        nameOfParticipant: 'Ramesh Kumar Patel',
        fatherHusbandName: 'Harkesh Patel',
        gender: 'Male',
        mobileNo: '9876543210',
        village: 'Sukhram',
        beneficiaryType: 'Direct',
      },
    ],
    theme: 'Organic Farming',
    activityName: 'Preparation of Vermicompost & Jeevamrit',
    dateOfTrainingMeeting: '2026-05-12',
    year: '2025-26',
    beneficiaryType: 'Direct',
    agenda: 'Hands-on training on preparing natural fertilizer to reduce cost of chemical inputs.',
    remarks: 'Farmer highly motivated. Built vermicompost bed in his home backyard.',
    createdAt: new Date(Date.now() - 18 * 24 * 3600 * 1000).toISOString()
  },
  {
    id: 'TR-002',
    meetingId: 'AT2606',
    cluster: 'Cluster-C',
    gramPanchayat: 'Gadadeori GP',
    village: 'Gadadeori',
    uniqueId: 'BEN-GAD-006',
    nameOfParticipant: 'Anita Tekam',
    fatherHusbandName: 'Shivpal Tekam',
    gender: 'Female',
    mobileNo: '6655443322',
    participants: [
      {
        uniqueId: 'BEN-GAD-006',
        nameOfParticipant: 'Anita Tekam',
        fatherHusbandName: 'Shivpal Tekam',
        gender: 'Female',
        mobileNo: '6655443322',
        village: 'Gadadeori',
        beneficiaryType: 'Direct',
      },
    ],
    theme: 'Maternal Nutrition',
    activityName: 'Nutri-garden Setup Training',
    dateOfTrainingMeeting: '2026-06-01',
    year: '2026-27',
    beneficiaryType: 'Direct',
    agenda: 'Promoting backyard organic vegetable cultivation for dietary diversity.',
    remarks: 'Distributed 8 types of vegetable seed kits during training.',
    createdAt: new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString()
  }
];

export const SEED_HEALTH_NUTRITION: Form3HealthNutrition[] = [
  {
    id: 'HN-001',
    cluster: 'Cluster-B',
    village: 'Banar',
    uniqueId: 'BEN-BAN-004',
    nameOfFarmer: 'Kamla Bai Markam',
    fatherHusbandName: 'Raju Singh Markam',
    gender: 'Female',
    beneficiaryType: 'Direct',
    year: '2025-26',
    season: 'Kharif',
    theme: 'Nutri-Kitchen Garden',
    activityName: 'Establishment of Circular Nutri-Garden',
    areaHa: 0.02,
    remark: 'Harvesting fresh spinach, okra, and tomatoes for family daily diet.',
    createdAt: new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString()
  }
];

export const SEED_CONVERGENCE: Form4Convergence[] = [
  {
    id: 'CONV-001',
    cluster: 'Cluster-C',
    village: 'Majhgoan',
    samagraId: '485761239',
    nameOfBeneficiary: 'Rajendra Prasad Dwivedi',
    fatherHusbandName: 'Hari Prasad Dwivedi',
    gender: 'Male',
    beneficiaryType: 'Direct',
    theme: 'Water Security',
    khasraNo: '344/2',
    areaPlannedHa: 0.40,
    nameOfDepartment: 'MGNREGS & Department of Agriculture',
    typesOfActivitiesWork: 'Farm Pond Construction',
    activityName: 'Kapil Dhara Farm Pond',
    length: 15,
    width: 15,
    height: 3,
    volumeCum: 675,
    capacityCrLiter: 0.0675,
    lat: 22.8456,
    long: 80.3421,
    implementationBy: 'Gram Panchayat Majhgoan',
    scheme: 'MGNREGS Convergence',
    estimatedAmount: 180000,
    planSubmittedDate: '2025-11-10',
    sanctionDate: '2026-01-15',
    tsAs: 'TS-ENG/AG-2026/45',
    areaCoveredHa: 0.40,
    workStatus: 'Completed',
    workStartingDate: '2026-02-01',
    workCompletionDate: '2026-04-20',
    completionYear: '2026-27',
    actualExpenses: 172500,
    evidencePhoto: 'Yes',
    evidenceProceedings: 'Yes',
    evidenceLetter: 'Yes',
    createdAt: new Date(Date.now() - 22 * 24 * 3600 * 1000).toISOString()
  }
];

export const SEED_SPRINKLER: Form5SprinklerActivity[] = [
  {
    id: 'SPR-001',
    cluster: 'Cluster-A',
    gramPanchayat: 'Sukhram GP',
    village: 'Sukhram',
    year: '2025-26',
    nameOfFarmer: 'Ramesh Kumar Patel',
    fatherHusbandName: 'Harkesh Patel',
    gender: 'Male',
    theme: 'Micro Irrigation',
    activity: 'Sprinkler Set Installation (15 Nozzles)',
    beneficiaryType: 'Direct',
    khasraNo: '112/4',
    contributionAmount: 2500,
    receiptNo: 'REC-2026-402',
    uniqueId: 'BEN-SUK-001',
    mobileNo: '9876543210',
    areaCoveredHac: 1.0,
    photo1: 'Available',
    photo2: 'Available',
    relatedDocuments: 'Verified subsidy invoice and land map.',
    createdAt: new Date(Date.now() - 11 * 24 * 3600 * 1000).toISOString()
  }
];

// Expand JS scientific-notation number string (e.g. "1.23456e+21") into plain digits
const expandExponentialString = (numStr: string): string => {
  const match = numStr.match(/^([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/);
  if (!match) return numStr;
  const [, sign, intPart, fracPart = '', expStr] = match;
  const exp = parseInt(expStr, 10);
  if (!Number.isFinite(exp)) return numStr;

  const digits = intPart + fracPart;
  const newDecimalPos = intPart.length + exp;

  if (newDecimalPos <= 0) {
    return `${sign}0.${'0'.repeat(-newDecimalPos)}${digits}`;
  }
  if (newDecimalPos >= digits.length) {
    return `${sign}${digits}${'0'.repeat(newDecimalPos - digits.length)}`;
  }
  return `${sign}${digits.slice(0, newDecimalPos)}.${digits.slice(newDecimalPos)}`;
};

const numberToPlainString = (val: number): string => {
  if (!Number.isFinite(val)) return '';
  if (Object.is(val, -0)) return '0';
  const raw = String(val);
  return /[eE]/.test(raw) ? expandExponentialString(raw) : raw;
};

const SENSITIVE_CSV_HEADER_RE =
  /(samagra|aadhaar|mobile|phone|account|ifsc|gstin|pan\b|pin\s*code|pincode|unique\s*id|khasra|voucher|receipt|station|village\s*code|meeting.*id|grant\s*code|budget\s*code|ts\/as|tsas|cert\s*no)/i;

const escapeCsvCell = (val: unknown, headerName = ''): string => {
  if (val === undefined || val === null) return '""';
  let strVal: string;
  if (typeof val === 'number') {
    strVal = numberToPlainString(val);
  } else if (val instanceof Date) {
    strVal = Number.isNaN(val.getTime()) ? '' : val.toISOString();
  } else if (typeof val === 'object') {
    strVal = JSON.stringify(val);
  } else {
    strVal = String(val);
  }

  const trimmed = strVal.replace(/\r?\n/g, ' ').trim();
  if (trimmed === '' || trimmed === '—') return '""';

  const safeText = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;

  // Preserve leading zeros, long numeric IDs (>=10 digits), and sensitive ID/account fields verbatim in Excel
  const forceExcelText =
    /^0\d+$/.test(safeText) ||
    /^\d{10,}$/.test(safeText) ||
    (SENSITIVE_CSV_HEADER_RE.test(headerName) && /^[\w\-/]+$/.test(safeText));

  if (forceExcelText) {
    return `"=""${safeText.replace(/"/g, '""')}"""`;
  }

  return `"${safeText.replace(/"/g, '""')}"`;
};

export interface CsvColumnDef {
  key: string;
  label: string;
}

// Export to CSV helper
export const convertToCSV = (data: any[], columns?: CsvColumnDef[]): string => {
  if (!Array.isArray(data) || data.length === 0) return '';
  if (Array.isArray(columns) && columns.length > 0) {
    const headerLine = columns
      .map((c) => `"${String(c.label).replace(/"/g, '""')}"`)
      .join(',');
    const rows = data.map((row) =>
      columns.map((c) => escapeCsvCell(row?.[c.key], c.label || c.key)).join(',')
    );
    return [headerLine, ...rows].join('\n');
  }

  const headerSet = new Set<string>();
  data.forEach((row) => {
    if (row && typeof row === 'object') {
      Object.keys(row).forEach((k) => headerSet.add(k));
    }
  });
  const headers = Array.from(headerSet);
  const headerLine = headers
    .map((h) => `"${String(h).replace(/"/g, '""')}"`)
    .join(',');
  const rows = data.map((row) =>
    headers.map((header) => escapeCsvCell(row?.[header], header)).join(',')
  );
  return [headerLine, ...rows].join('\n');
};

export const downloadCSV = (data: any[], filename: string, columns?: CsvColumnDef[]) => {
  const csvContent = convertToCSV(data, columns);
  const safeBaseName = String(filename || 'export').replace(/\.csv$/i, '');
  // Prepend UTF-8 BOM so Excel preserves Unicode / Hindi headers and text cleanly
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${safeBaseName}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

