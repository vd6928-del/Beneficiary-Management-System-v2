/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Beneficiary,
  LandRecord,
  SwcWorkRecord,
  VillageType,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { canEditRecordForProfile } from '../lib/roles';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import {
  SWC_HAS_DIMENSIONS_OPTIONS,
  SWC_MONTH_OPTIONS,
  SWC_OWNERSHIP_OPTIONS,
  SWC_TYPE_OF_WORK_OPTIONS,
  SWC_WORK_CATEGORY_OPTIONS,
  SWC_WORK_STATUS_OPTIONS,
  SWC_YEAR_OPTIONS,
  computeSwcEarthworkCum,
  computeSwcTotalContribution,
  formatSwcAreaHa,
  formatSwcCurrency,
  formatSwcEarthwork,
  getSwcActivitiesForCategory,
  isSwcBiologicalCategory,
  isSwcIndividualOwnership,
  isSwcOtherOwnership,
  parseSwcNonNegativeInt,
  parseSwcNonNegativeNumber,
  validateSwcWorkDates,
} from '../lib/swcWorkRules';
import {
  TempFormAttachmentPayload,
  downloadTempFormAttachment,
  formatFileSize,
  parseTempFormAttachment,
  readAndOptimizePhotoFile,
  serializeTempFormAttachment,
} from '../utils/tempFormAttachments';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import RecordDetailModal from './RecordDetailModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import {
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Compass,
  Download,
  Edit2,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  IndianRupee,
  Layers,
  MapPin,
  RotateCcw,
  Ruler,
  Save,
  Search,
  Sprout,
  Table2,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';

interface SwcWorkFormProps {
  swcWorks: SwcWorkRecord[];
  beneficiaries: Beneficiary[];
  landRecords: LandRecord[];
  onAdd: (record: SwcWorkRecord) => void | Promise<void>;
  onUpdate: (record: SwcWorkRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: SwcWorkRecord | null;
  onClearExternalEdit?: () => void;
}

type PhotoSlotKey = 'before' | 'during' | 'after';

const SWC_DETAILED_COLUMN_GROUPS: Array<{
  groupLabel: string;
  headerClass: string;
  subHeaderClass: string;
  columns: string[];
}> = [
  {
    groupLabel: 'Identification & Geography',
    headerClass: 'bg-slate-200 text-slate-900',
    subHeaderClass: 'bg-slate-100 text-slate-700',
    columns: [
      'S.No',
      'Record ID',
      'Organization',
      'Project',
      'Office Level',
      'Office Name',
      'State',
      'District',
      'Tehsil',
      'Block',
      'Cluster',
      'Gram Panchayat',
      'Village',
    ],
  },
  {
    groupLabel: 'Ownership & Beneficiary Details',
    headerClass: 'bg-emerald-100 text-emerald-950',
    subHeaderClass: 'bg-emerald-50 text-emerald-900',
    columns: [
      'Ownership',
      'Other Ownership Name',
      'Family Unique ID',
      'Member Unique ID',
      'Beneficiary Name',
      'Father / Husband Name',
      'Gender',
      'Aadhaar Number',
      'Mobile Number',
    ],
  },
  {
    groupLabel: 'Land / Khasra Details',
    headerClass: 'bg-teal-100 text-teal-950',
    subHeaderClass: 'bg-teal-50 text-teal-900',
    columns: ['Khasra / Survey Number', 'Total Area (ha)'],
  },
  {
    groupLabel: 'Work Classification & Schedule',
    headerClass: 'bg-indigo-100 text-indigo-950',
    subHeaderClass: 'bg-indigo-50 text-indigo-900',
    columns: [
      'SWC Work Category',
      'Activity / Work',
      'Type of Work',
      'Work Status',
      'Year of Work',
      'Month of Work',
      'Work Starting Date',
      'Work End Date',
      'Work Site GPS (Lat/Long)',
    ],
  },
  {
    groupLabel: 'Dimensions, Earthwork & Output',
    headerClass: 'bg-sky-100 text-sky-950',
    subHeaderClass: 'bg-sky-50 text-sky-900',
    columns: [
      'Has Dimensions?',
      'No. of Units',
      'Avg Width (m)',
      'Avg Height / Depth (m)',
      'Avg Length (m)',
      'Earth Work (m³)',
      'Saplings / Slips Count',
      'Area Treated (ha)',
    ],
  },
  {
    groupLabel: 'Costs & Contributions (₹)',
    headerClass: 'bg-amber-100 text-amber-950',
    subHeaderClass: 'bg-amber-50 text-amber-900',
    columns: [
      'Estimated Cost (INR)',
      'Total Actual Expenses (INR)',
      'Cash Contribution (INR)',
      'Kind / Shramdan Contribution (INR)',
      'Total Contribution (INR)',
    ],
  },
  {
    groupLabel: 'Geo-tagged Photos & Timestamps',
    headerClass: 'bg-violet-100 text-violet-950',
    subHeaderClass: 'bg-violet-50 text-violet-900',
    columns: [
      'Before Work Photo',
      'Before Photo GPS',
      'Before Photo Captured At',
      'During Work Photo',
      'During Photo GPS',
      'During Photo Captured At',
      'After Work Photo',
      'After Photo GPS',
      'After Photo Captured At',
    ],
  },
  {
    groupLabel: 'Remarks & Audit Metadata',
    headerClass: 'bg-rose-100 text-rose-950',
    subHeaderClass: 'bg-rose-50 text-rose-900',
    columns: [
      'Remarks',
      'Entry Date',
      'Entry Month',
      'Created By',
      'Role',
      'Created At',
    ],
  },
];

function formatPhotoTimestamp(ts?: string): string {
  if (!ts) return '';
  const dt = new Date(ts);
  return Number.isNaN(dt.getTime()) ? ts : dt.toLocaleString('en-IN');
}

function getCurrentGpsString(): Promise<string> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve('');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
      },
      () => resolve(''),
      { enableHighAccuracy: true, timeout: 5000 }
    );
  });
}

function getDefaultFinancialYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const shortEnd = String((startYear + 1) % 100).padStart(2, '0');
  const candidate = `${startYear}-${shortEnd}`;
  return (SWC_YEAR_OPTIONS as readonly string[]).includes(candidate) ? candidate : '2025-26';
}

function getDefaultMonthName(): string {
  const idx = new Date().getMonth();
  return SWC_MONTH_OPTIONS[idx] || 'January';
}

function deriveFyAndMonthFromIsoDate(isoDate: string): { fyYear: string; month: string } {
  const match = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { fyYear: '', month: '' };
  const year = Number(match[1]);
  const monthNum = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) {
    return { fyYear: '', month: '' };
  }
  const fyStartYear = monthNum >= 4 ? year : year - 1;
  const fyYear = `${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`;
  const month = SWC_MONTH_OPTIONS[monthNum - 1] || '';
  return { fyYear, month };
}

function buildIsoDateForFyMonth(
  fyYearInput: string,
  monthName: string,
  existingDate: string,
  defaultDay: 'first' | 'last' = 'first'
): { nextDate: string; nextFyYear: string } {
  const monthIdx = (SWC_MONTH_OPTIONS as readonly string[]).indexOf(monthName);
  if (monthIdx < 0) {
    return { nextDate: '', nextFyYear: fyYearInput };
  }
  const monthNumber = monthIdx + 1;
  const today = new Date();
  const cleanFy = String(fyYearInput || '').trim();
  const fallbackFy =
    deriveFyAndMonthFromIsoDate(existingDate).fyYear || getDefaultFinancialYear();
  const fyMatch = cleanFy.match(/^(\d{4})-(\d{2}|\d{4})$/);
  const resolvedFy = fyMatch ? cleanFy : fallbackFy;
  const resolvedMatch = resolvedFy.match(/^(\d{4})-/);
  const fyStartYear = resolvedMatch ? Number(resolvedMatch[1]) : today.getFullYear();
  const calendarYear = monthNumber >= 4 ? fyStartYear : fyStartYear + 1;
  const maxDay = new Date(calendarYear, monthNumber, 0).getDate();

  let targetDay = defaultDay === 'last' ? maxDay : 1;
  const existingMatch = String(existingDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (existingMatch) {
    const existingDay = Number(existingMatch[3]);
    if (Number.isFinite(existingDay) && existingDay >= 1) {
      targetDay = Math.min(existingDay, maxDay);
    }
  }

  const nextDate = `${calendarYear}-${String(monthNumber).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
  return { nextDate, nextFyYear: resolvedFy };
}

function getBeneficiaryAadhaar(b: Beneficiary): string {
  return String((b as any).aadhaarNo || (b as any).aadhaarNumber || '').trim();
}

function getBeneficiaryMobile(b: Beneficiary): string {
  return String(b.mobileNo || (b as any).mobileNumber || '').trim();
}

export default function SwcWorkForm({
  swcWorks,
  beneficiaries,
  landRecords,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: SwcWorkFormProps) {
  const { profile } = useAuth();
  const { organizations, scopedProjects } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editId, setEditId] = useState<string | null>(null);

  // Ownership & Beneficiary fields
  const [ownership, setOwnership] = useState<string>('Individual');
  const [ownershipOtherName, setOwnershipOtherName] = useState('');
  const [familyUniqueId, setFamilyUniqueId] = useState('');
  const [memberUniqueId, setMemberUniqueId] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [khasraNumber, setKhasraNumber] = useState('');
  const [khasraCustomMode, setKhasraCustomMode] = useState(false);
  const [totalAreaHa, setTotalAreaHa] = useState('');
  const [areaCustomMode, setAreaCustomMode] = useState(false);

  // SWC Classification, Schedule & Location fields
  const [swcWorkCategory, setSwcWorkCategory] = useState<string>('Area Treatment');
  const [activityWork, setActivityWork] = useState<string>('Contour Bunding');
  const [typeOfWork, setTypeOfWork] = useState<string>('New');
  const [workStatus, setWorkStatus] = useState<string>('Planned');
  const [workYear, setWorkYear] = useState<string>(() => getDefaultFinancialYear());
  const [workMonth, setWorkMonth] = useState<string>(() => getDefaultMonthName());
  const [workStartingDate, setWorkStartingDate] = useState('');
  const [workEndDate, setWorkEndDate] = useState('');
  const [gpsCoordinates, setGpsCoordinates] = useState('');
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  // Cost & Beneficiary Contribution
  const [estimatedCost, setEstimatedCost] = useState('');
  const [totalActualExpenses, setTotalActualExpenses] = useState('');
  const [cashContribution, setCashContribution] = useState('');
  const [kindShramdanContribution, setKindShramdanContribution] = useState('');

  // Dimensions, Saplings & Area Treated
  const [hasDimensions, setHasDimensions] = useState<string>('Yes');
  const [numUnits, setNumUnits] = useState('');
  const [avgWidthM, setAvgWidthM] = useState('');
  const [avgHeightDepthM, setAvgHeightDepthM] = useState('');
  const [avgLengthM, setAvgLengthM] = useState('');
  const [saplingsSlipsCount, setSaplingsSlipsCount] = useState('');
  const [areaTreatedHa, setAreaTreatedHa] = useState('');

  // Geo-tagged Photos
  const [beforeWorkPhoto, setBeforeWorkPhoto] = useState('');
  const [beforeWorkPhotoGps, setBeforeWorkPhotoGps] = useState('');
  const [beforeWorkPhotoCapturedAt, setBeforeWorkPhotoCapturedAt] = useState('');
  const [duringWorkPhoto, setDuringWorkPhoto] = useState('');
  const [duringWorkPhotoGps, setDuringWorkPhotoGps] = useState('');
  const [duringWorkPhotoCapturedAt, setDuringWorkPhotoCapturedAt] = useState('');
  const [afterWorkPhoto, setAfterWorkPhoto] = useState('');
  const [afterWorkPhotoGps, setAfterWorkPhotoGps] = useState('');
  const [afterWorkPhotoCapturedAt, setAfterWorkPhotoCapturedAt] = useState('');
  const [uploadingPhotoSlot, setUploadingPhotoSlot] = useState<PhotoSlotKey | null>(null);

  const [remarks, setRemarks] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Table state
  const [tableViewMode, setTableViewMode] = useState<'summary' | 'detailed'>('summary');
  const [tableSearch, setTableSearch] = useState('');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [viewRecord, setViewRecord] = useState<SwcWorkRecord | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    title: string;
    attachment: TempFormAttachmentPayload;
    gps?: string;
    capturedAt?: string;
  } | null>(null);

  // Arithmetic CAPTCHA delete guard
  const [deleteTarget, setDeleteTarget] = useState<SwcWorkRecord | null>(null);

  const beforeCameraRef = useRef<HTMLInputElement | null>(null);
  const beforeFileRef = useRef<HTMLInputElement | null>(null);
  const duringCameraRef = useRef<HTMLInputElement | null>(null);
  const duringFileRef = useRef<HTMLInputElement | null>(null);
  const afterCameraRef = useRef<HTMLInputElement | null>(null);
  const afterFileRef = useRef<HTMLInputElement | null>(null);

  const inputCls =
    'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition';
  const readOnlyCls =
    'w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-700 font-medium cursor-not-allowed';
  const labelCls = 'block text-xs font-semibold text-slate-700 mb-1';
  const sectionHeaderCls =
    'text-xs font-bold uppercase tracking-wider text-slate-900 bg-[#C6D9FC] border border-[#B2CAFA] rounded-lg px-3 py-2 flex items-center gap-1.5';

  const isIndividual = isSwcIndividualOwnership(ownership);
  const isOtherOwnership = isSwcOtherOwnership(ownership);
  const isBiological = isSwcBiologicalCategory(swcWorkCategory);

  const activityOptions = useMemo(
    () => getSwcActivitiesForCategory(swcWorkCategory),
    [swcWorkCategory]
  );

  const totalContribution = useMemo(
    () => computeSwcTotalContribution(cashContribution, kindShramdanContribution),
    [cashContribution, kindShramdanContribution]
  );

  const earthworkCum = useMemo(
    () =>
      computeSwcEarthworkCum(
        hasDimensions,
        numUnits,
        avgWidthM,
        avgHeightDepthM,
        avgLengthM
      ),
    [hasDimensions, numUnits, avgWidthM, avgHeightDepthM, avgLengthM]
  );

  const dateValidationError = useMemo(
    () => validateSwcWorkDates(workStartingDate, workEndDate),
    [workStartingDate, workEndDate]
  );

  const handleWorkYearChange = (nextYear: string) => {
    setWorkYear(nextYear);
    if (!nextYear) return;
    const activeMonth =
      workMonth || deriveFyAndMonthFromIsoDate(workStartingDate || workEndDate).month;
    if (!activeMonth) return;

    const { nextDate: nextStart } = buildIsoDateForFyMonth(
      nextYear,
      activeMonth,
      workStartingDate,
      'first'
    );
    if (workStartingDate) {
      setWorkStartingDate(nextStart);
    }
    if (workEndDate) {
      const startInfo = deriveFyAndMonthFromIsoDate(workStartingDate);
      const endInfo = deriveFyAndMonthFromIsoDate(workEndDate);
      if (!workStartingDate || endInfo.month === startInfo.month) {
        const { nextDate: nextEnd } = buildIsoDateForFyMonth(
          nextYear,
          activeMonth,
          workEndDate,
          'last'
        );
        setWorkEndDate(workStartingDate && nextEnd < nextStart ? nextStart : nextEnd);
      } else if (workStartingDate && workEndDate < nextStart) {
        setWorkEndDate(nextStart);
      }
    }
    if (!workMonth) setWorkMonth(activeMonth);
  };

  const handleWorkMonthChange = (nextMonth: string) => {
    setWorkMonth(nextMonth);
    if (!nextMonth) {
      setWorkStartingDate('');
      setWorkEndDate('');
      return;
    }
    const { nextDate: nextStart, nextFyYear } = buildIsoDateForFyMonth(
      workYear,
      nextMonth,
      workStartingDate,
      'first'
    );
    const { nextDate: rawEnd } = buildIsoDateForFyMonth(
      nextFyYear,
      nextMonth,
      workEndDate,
      'last'
    );
    const nextEnd = rawEnd && rawEnd < nextStart ? nextStart : rawEnd;
    setWorkStartingDate(nextStart);
    setWorkEndDate(nextEnd);
    if (nextFyYear && nextFyYear !== workYear) {
      setWorkYear(nextFyYear);
    }
  };

  const handleWorkStartingDateChange = (nextDate: string) => {
    setWorkStartingDate(nextDate);
    if (!nextDate) {
      if (workEndDate) {
        const derived = deriveFyAndMonthFromIsoDate(workEndDate);
        if (derived.fyYear) setWorkYear(derived.fyYear);
        if (derived.month) setWorkMonth(derived.month);
      } else {
        setWorkMonth('');
      }
      return;
    }
    const derived = deriveFyAndMonthFromIsoDate(nextDate);
    if (derived.fyYear) setWorkYear(derived.fyYear);
    if (derived.month) setWorkMonth(derived.month);
    if (workEndDate && workEndDate < nextDate) {
      setWorkEndDate(nextDate);
    }
  };

  const handleWorkEndDateChange = (nextDate: string) => {
    setWorkEndDate(nextDate);
    if (!nextDate) {
      if (!workStartingDate) {
        setWorkMonth('');
      }
      return;
    }
    if (!workStartingDate) {
      const derived = deriveFyAndMonthFromIsoDate(nextDate);
      if (derived.fyYear) setWorkYear(derived.fyYear);
      if (derived.month) setWorkMonth(derived.month);
    }
  };

  const handleCategoryChange = (nextCategory: string) => {
    setSwcWorkCategory(nextCategory);
    const nextActivities = getSwcActivitiesForCategory(nextCategory);
    setActivityWork(nextActivities[0] || '');
    // Biological category rule: default Has Dimensions? to No
    if (isSwcBiologicalCategory(nextCategory)) {
      setHasDimensions('No');
    } else {
      setHasDimensions('Yes');
    }
  };

  const beneficiaryByUniqueId = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    for (const b of beneficiaries) {
      const key = (b.uniqueId || '').trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, b);
    }
    return map;
  }, [beneficiaries]);

  const linkedBeneficiary = useMemo(() => {
    const key = memberUniqueId.trim().toLowerCase();
    if (!key) return null;
    return beneficiaryByUniqueId.get(key) || null;
  }, [beneficiaryByUniqueId, memberUniqueId]);

  const scopedBeneficiaries = useMemo(() => {
    return beneficiaries.filter((b) => {
      if (projectGeo.organizationId && b.organizationId && b.organizationId !== projectGeo.organizationId) {
        return false;
      }
      if (projectGeo.projectId && b.projectId && b.projectId !== projectGeo.projectId) {
        return false;
      }
      if (
        projectGeo.villageName &&
        (b.village || b.villageName || '').trim().toLowerCase() !==
          projectGeo.villageName.trim().toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [beneficiaries, projectGeo.organizationId, projectGeo.projectId, projectGeo.villageName]);

  const matchedLandRecords = useMemo(() => {
    const memId = memberUniqueId.trim().toLowerCase();
    const famId = familyUniqueId.trim().toLowerCase();
    const nameLower = beneficiaryName.trim().toLowerCase();
    const villageLower = (projectGeo.villageName || '').trim().toLowerCase();

    const byMemberOrFamily = landRecords.filter((lr) => {
      const lrUid = (lr.uniqueId || '').trim().toLowerCase();
      const lrBen = lrUid ? beneficiaryByUniqueId.get(lrUid) : undefined;
      const lrFam = (
        lrBen ? resolveBeneficiaryFamilyUniqueId(lrBen) || lrBen.familyUniqueId || '' : ''
      )
        .trim()
        .toLowerCase();
      const lrName = (lr.farmerName || '').trim().toLowerCase();
      if (memId && lrUid && lrUid === memId) return true;
      if (famId && lrFam && lrFam === famId) return true;
      if (nameLower && lrName && lrName === nameLower) {
        if (!villageLower) return true;
        return (lr.village || lr.villageName || '').trim().toLowerCase() === villageLower;
      }
      return false;
    });

    if (byMemberOrFamily.length > 0) return byMemberOrFamily;
    if (villageLower) {
      return landRecords.filter(
        (lr) => (lr.village || lr.villageName || '').trim().toLowerCase() === villageLower
      );
    }
    return landRecords;
  }, [landRecords, beneficiaryByUniqueId, memberUniqueId, familyUniqueId, beneficiaryName, projectGeo.villageName]);

  const khasraOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: { khasra: string; totalAreaHa: number; farmerName: string }[] = [];
    for (const lr of matchedLandRecords) {
      const k = (lr.khasraNumber || '').trim();
      if (!k || seen.has(k.toLowerCase())) continue;
      seen.add(k.toLowerCase());
      opts.push({
        khasra: k,
        totalAreaHa: parseSwcNonNegativeNumber(lr.totalLandHoldingHa),
        farmerName: lr.farmerName || '',
      });
    }
    return opts;
  }, [matchedLandRecords]);

  const areaOptions = useMemo(() => {
    const matchingKhasra = khasraNumber.trim().toLowerCase();
    const values = new Set<string>();
    const out: { value: string; label: string }[] = [];
    for (const lr of matchedLandRecords) {
      const area = parseSwcNonNegativeNumber(lr.totalLandHoldingHa);
      if (area <= 0) continue;
      const valStr = String(Number(area.toFixed(4)));
      if (matchingKhasra && (lr.khasraNumber || '').trim().toLowerCase() !== matchingKhasra) {
        continue;
      }
      if (!values.has(valStr)) {
        values.add(valStr);
        out.push({
          value: valStr,
          label: `${Number(area.toFixed(4))} ha${lr.khasraNumber ? ` (Khasra: ${lr.khasraNumber})` : ''}`,
        });
      }
    }
    if (out.length === 0) {
      for (const lr of matchedLandRecords) {
        const area = parseSwcNonNegativeNumber(lr.totalLandHoldingHa);
        if (area <= 0) continue;
        const valStr = String(Number(area.toFixed(4)));
        if (!values.has(valStr)) {
          values.add(valStr);
          out.push({
            value: valStr,
            label: `${Number(area.toFixed(4))} ha${lr.khasraNumber ? ` (Khasra: ${lr.khasraNumber})` : ''}`,
          });
        }
      }
    }
    return out;
  }, [matchedLandRecords, khasraNumber]);

  useEffect(() => {
    if (editId) return;
    setProjectGeo((prev) => resolveGeoSelection(prev));
  }, [resolveGeoSelection, editId]);

  const clearLinkedBeneficiary = () => {
    setFamilyUniqueId('');
    setMemberUniqueId('');
    setBeneficiaryName('');
    setFatherHusbandName('');
    setGender('');
    setAadhaarNumber('');
    setMobileNumber('');
  };

  const handleBeneficiarySelect = (b: Beneficiary) => {
    const famId = resolveBeneficiaryFamilyUniqueId(b);
    setFamilyUniqueId(famId || b.familyUniqueId || '');
    setMemberUniqueId(b.uniqueId || '');
    setBeneficiaryName(b.name || '');
    setFatherHusbandName(b.fatherHusbandName || '');
    setGender(b.gender || '');
    setAadhaarNumber(getBeneficiaryAadhaar(b));
    setMobileNumber(getBeneficiaryMobile(b));
    setProjectGeo((prev) =>
      resolveGeoSelection({
        organizationId: b.organizationId || prev.organizationId,
        organizationName: b.organizationName || prev.organizationName,
        projectId: b.projectId || prev.projectId,
        projectName: b.projectName || prev.projectName,
        stateName: b.stateName || prev.stateName,
        districtName: b.districtName || prev.districtName,
        tehsilName: b.tehsilName || prev.tehsilName,
        blockName: b.blockName || prev.blockName,
        clusterName: b.clusterName || b.cluster || prev.clusterName,
        gramPanchayat: b.gramPanchayat || prev.gramPanchayat,
        villageName: b.villageName || b.village || prev.villageName,
      })
    );

    const uidLower = (b.uniqueId || '').trim().toLowerCase();
    const matchedParcel = landRecords.find(
      (lr) => (lr.uniqueId || '').trim().toLowerCase() === uidLower && (lr.khasraNumber || '').trim()
    );
    if (matchedParcel) {
      setKhasraNumber(matchedParcel.khasraNumber.trim());
      setKhasraCustomMode(false);
      if (parseSwcNonNegativeNumber(matchedParcel.totalLandHoldingHa) > 0) {
        setTotalAreaHa(String(Number(matchedParcel.totalLandHoldingHa.toFixed(4))));
        setAreaCustomMode(false);
      }
    }
  };

  const handleKhasraDropdownChange = (val: string) => {
    if (val === '__CUSTOM__') {
      setKhasraCustomMode(true);
      return;
    }
    setKhasraCustomMode(false);
    setKhasraNumber(val);
    const match = khasraOptions.find((o) => o.khasra === val);
    if (match && match.totalAreaHa > 0) {
      setTotalAreaHa(String(Number(match.totalAreaHa.toFixed(4))));
      setAreaCustomMode(false);
    }
  };

  const handleCaptureGps = async () => {
    setGpsNotice(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice('GPS geolocation is not supported in this browser. Please enter Latitude, Longitude manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoordinates(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
      },
      () => {
        setGpsNotice('Unable to read GPS location. Allow location permission or enter Latitude, Longitude manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePhotoUpload = async (slot: PhotoSlotKey, file: File | null) => {
    if (!file) return;
    setUploadingPhotoSlot(slot);
    setFormError(null);
    try {
      const [payload, capturedGps] = await Promise.all([
        readAndOptimizePhotoFile(file),
        getCurrentGpsString(),
      ]);
      const serialized = serializeTempFormAttachment(payload);
      const stampedGps = capturedGps || gpsCoordinates.trim();
      const capturedAt = new Date().toISOString();

      if (slot === 'before') {
        setBeforeWorkPhoto(serialized);
        setBeforeWorkPhotoGps(stampedGps);
        setBeforeWorkPhotoCapturedAt(capturedAt);
      } else if (slot === 'during') {
        setDuringWorkPhoto(serialized);
        setDuringWorkPhotoGps(stampedGps);
        setDuringWorkPhotoCapturedAt(capturedAt);
      } else {
        setAfterWorkPhoto(serialized);
        setAfterWorkPhotoGps(stampedGps);
        setAfterWorkPhotoCapturedAt(capturedAt);
      }
      if (!gpsCoordinates.trim() && capturedGps) {
        setGpsCoordinates(capturedGps);
      }
    } catch (err: any) {
      setFormError(err?.message || 'Unable to process selected photo.');
    } finally {
      setUploadingPhotoSlot(null);
    }
  };

  const clearPhoto = (slot: PhotoSlotKey) => {
    if (slot === 'before') {
      setBeforeWorkPhoto('');
      setBeforeWorkPhotoGps('');
      setBeforeWorkPhotoCapturedAt('');
    } else if (slot === 'during') {
      setDuringWorkPhoto('');
      setDuringWorkPhotoGps('');
      setDuringWorkPhotoCapturedAt('');
    } else {
      setAfterWorkPhoto('');
      setAfterWorkPhotoGps('');
      setAfterWorkPhotoCapturedAt('');
    }
  };

  const resetForm = (keepGeo = true) => {
    setEditId(null);
    if (!keepGeo) {
      setProjectGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    }
    setOwnership('Individual');
    setOwnershipOtherName('');
    clearLinkedBeneficiary();
    setKhasraNumber('');
    setKhasraCustomMode(false);
    setTotalAreaHa('');
    setAreaCustomMode(false);
    setSwcWorkCategory('Area Treatment');
    setActivityWork('Contour Bunding');
    setTypeOfWork('New');
    setWorkStatus('Planned');
    setWorkYear(getDefaultFinancialYear());
    setWorkMonth(getDefaultMonthName());
    setWorkStartingDate('');
    setWorkEndDate('');
    setGpsCoordinates('');
    setGpsNotice(null);
    setEstimatedCost('');
    setTotalActualExpenses('');
    setCashContribution('');
    setKindShramdanContribution('');
    setHasDimensions('Yes');
    setNumUnits('');
    setAvgWidthM('');
    setAvgHeightDepthM('');
    setAvgLengthM('');
    setSaplingsSlipsCount('');
    setAreaTreatedHa('');
    setBeforeWorkPhoto('');
    setBeforeWorkPhotoGps('');
    setBeforeWorkPhotoCapturedAt('');
    setDuringWorkPhoto('');
    setDuringWorkPhotoGps('');
    setDuringWorkPhotoCapturedAt('');
    setAfterWorkPhoto('');
    setAfterWorkPhotoGps('');
    setAfterWorkPhotoCapturedAt('');
    setRemarks('');
    setFormError(null);
    onClearExternalEdit?.();
  };

  const populateForEdit = (rec: SwcWorkRecord) => {
    setEditId(rec.id);
    setProjectGeo(
      resolveGeoSelection({
        organizationId: rec.organizationId,
        organizationName: rec.organizationName,
        projectId: rec.projectId,
        projectName: rec.projectName,
        stateName: rec.stateName,
        districtName: rec.districtName,
        tehsilName: rec.tehsilName,
        blockName: rec.blockName,
        clusterName: rec.clusterName || rec.cluster,
        gramPanchayat: rec.gramPanchayat,
        villageName: rec.villageName || rec.village,
      })
    );
    setOwnership(rec.ownership || 'Individual');
    setOwnershipOtherName(rec.ownershipOtherName || '');
    setFamilyUniqueId(rec.familyUniqueId || '');
    setMemberUniqueId(rec.memberUniqueId || '');
    setBeneficiaryName(rec.beneficiaryName || '');
    setFatherHusbandName(rec.fatherHusbandName || '');
    setGender(rec.gender || '');
    setAadhaarNumber(rec.aadhaarNumber || '');
    setMobileNumber(rec.mobileNumber || '');
    setKhasraNumber(rec.khasraNumber || '');
    setKhasraCustomMode(false);
    setTotalAreaHa(
      rec.totalAreaHa && Number(rec.totalAreaHa) > 0 ? String(rec.totalAreaHa) : ''
    );
    setAreaCustomMode(false);
    const cat = rec.swcWorkCategory || 'Area Treatment';
    setSwcWorkCategory(cat);
    const allowedActs = getSwcActivitiesForCategory(cat);
    setActivityWork(rec.activityWork || allowedActs[0] || '');
    setTypeOfWork(rec.typeOfWork || 'New');
    setWorkStatus(rec.workStatus || 'Planned');
    const editDerived = deriveFyAndMonthFromIsoDate(
      rec.workStartingDate || rec.workEndDate || ''
    );
    setWorkYear(rec.workYear || editDerived.fyYear || getDefaultFinancialYear());
    setWorkMonth(rec.workMonth || editDerived.month || getDefaultMonthName());
    setWorkStartingDate(rec.workStartingDate || '');
    setWorkEndDate(rec.workEndDate || '');
    setGpsCoordinates(rec.gpsCoordinates || '');
    setEstimatedCost(rec.estimatedCost ? String(rec.estimatedCost) : '');
    setTotalActualExpenses(rec.totalActualExpenses ? String(rec.totalActualExpenses) : '');
    setCashContribution(rec.cashContribution ? String(rec.cashContribution) : '');
    setKindShramdanContribution(
      rec.kindShramdanContribution ? String(rec.kindShramdanContribution) : ''
    );
    const defaultDim = isSwcBiologicalCategory(cat) ? 'No' : 'Yes';
    setHasDimensions(
      rec.hasDimensions === 'Yes' || rec.hasDimensions === 'No'
        ? rec.hasDimensions
        : defaultDim
    );
    setNumUnits(rec.numUnits ? String(rec.numUnits) : '');
    setAvgWidthM(rec.avgWidthM ? String(rec.avgWidthM) : '');
    setAvgHeightDepthM(rec.avgHeightDepthM ? String(rec.avgHeightDepthM) : '');
    setAvgLengthM(rec.avgLengthM ? String(rec.avgLengthM) : '');
    setSaplingsSlipsCount(
      rec.saplingsSlipsCount && Number(rec.saplingsSlipsCount) > 0
        ? String(rec.saplingsSlipsCount)
        : ''
    );
    setAreaTreatedHa(
      rec.areaTreatedHa && Number(rec.areaTreatedHa) > 0 ? String(rec.areaTreatedHa) : ''
    );
    setBeforeWorkPhoto(rec.beforeWorkPhoto || '');
    setBeforeWorkPhotoGps(rec.beforeWorkPhotoGps || '');
    setBeforeWorkPhotoCapturedAt(rec.beforeWorkPhotoCapturedAt || '');
    setDuringWorkPhoto(rec.duringWorkPhoto || '');
    setDuringWorkPhotoGps(rec.duringWorkPhotoGps || '');
    setDuringWorkPhotoCapturedAt(rec.duringWorkPhotoCapturedAt || '');
    setAfterWorkPhoto(rec.afterWorkPhoto || '');
    setAfterWorkPhotoGps(rec.afterWorkPhotoGps || '');
    setAfterWorkPhotoCapturedAt(rec.afterWorkPhotoCapturedAt || '');
    setRemarks(rec.remarks || '');
    setFormError(null);
    setFormSuccess(null);
    onShowEntryForm?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      populateForEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (organizations.length > 0 && !projectGeo.organizationId?.trim()) {
      setFormError('Please select a Registered Organization first.');
      return;
    }
    if (scopedProjects.length > 0 && !projectGeo.projectId?.trim()) {
      setFormError('Please select a Registered Project first.');
      return;
    }
    const missingGeo: string[] = [];
    if (!projectGeo.stateName?.trim()) missingGeo.push('State');
    if (!projectGeo.districtName?.trim()) missingGeo.push('District');
    if (!projectGeo.tehsilName?.trim()) missingGeo.push('Tehsil');
    if (!projectGeo.blockName?.trim()) missingGeo.push('Block');
    if (!projectGeo.clusterName?.trim()) missingGeo.push('Cluster');
    if (!projectGeo.gramPanchayat?.trim()) missingGeo.push('Gram Panchayat');
    const resolvedVillage = (projectGeo.villageName || '').trim() as VillageType;
    if (!resolvedVillage) missingGeo.push('Village');
    if (missingGeo.length > 0) {
      setFormError(
        `Please select all required Geographic Hierarchy fields: ${missingGeo.join(', ')}.`
      );
      return;
    }

    if (isOtherOwnership && !ownershipOtherName.trim()) {
      setFormError('Please specify the name for "Other" Ownership.');
      return;
    }

    if (isIndividual) {
      const missingIds: string[] = [];
      if (!familyUniqueId.trim()) missingIds.push('Family Unique ID');
      if (!memberUniqueId.trim()) missingIds.push('Member Unique ID');
      if (!aadhaarNumber.trim()) missingIds.push('Aadhaar Number');
      if (missingIds.length > 0) {
        setFormError(
          `For Individual ownership, the following fields are mandatory: ${missingIds.join(', ')}.`
        );
        return;
      }
    }

    if (!swcWorkCategory.trim()) {
      setFormError('Please select an SWC Work Category.');
      return;
    }
    if (!activityWork.trim()) {
      setFormError('Please select an Activity / Work.');
      return;
    }

    if (dateValidationError) {
      setFormError(dateValidationError);
      return;
    }

    const useDimensions = hasDimensions === 'Yes';
    const record: SwcWorkRecord = {
      id: editId || generateId(),
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || undefined,
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || undefined,
      clusterName: projectGeo.clusterName || undefined,
      gramPanchayat: projectGeo.gramPanchayat || '',
      villageName: resolvedVillage,
      village: resolvedVillage,
      cluster: projectGeo.clusterName || '',
      ownership: ownership.trim() || 'Individual',
      ownershipOtherName: isOtherOwnership ? ownershipOtherName.trim() : '',
      familyUniqueId: familyUniqueId.trim(),
      memberUniqueId: memberUniqueId.trim(),
      beneficiaryName: beneficiaryName.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender: gender.trim(),
      aadhaarNumber: aadhaarNumber.trim(),
      mobileNumber: mobileNumber.trim(),
      khasraNumber: khasraNumber.trim(),
      totalAreaHa: parseSwcNonNegativeNumber(totalAreaHa),
      swcWorkCategory: swcWorkCategory.trim(),
      activityWork: activityWork.trim(),
      typeOfWork: typeOfWork.trim() || 'New',
      workStatus: workStatus.trim() || 'Planned',
      workYear: workYear.trim(),
      workMonth: workMonth.trim(),
      workStartingDate: workStartingDate.trim(),
      workEndDate: workEndDate.trim(),
      gpsCoordinates: gpsCoordinates.trim(),
      estimatedCost: parseSwcNonNegativeNumber(estimatedCost),
      totalActualExpenses: parseSwcNonNegativeNumber(totalActualExpenses),
      cashContribution: parseSwcNonNegativeNumber(cashContribution),
      kindShramdanContribution: parseSwcNonNegativeNumber(kindShramdanContribution),
      totalContribution,
      hasDimensions: useDimensions ? 'Yes' : 'No',
      numUnits: useDimensions ? parseSwcNonNegativeNumber(numUnits) : 0,
      avgWidthM: useDimensions ? parseSwcNonNegativeNumber(avgWidthM) : 0,
      avgHeightDepthM: useDimensions ? parseSwcNonNegativeNumber(avgHeightDepthM) : 0,
      avgLengthM: useDimensions ? parseSwcNonNegativeNumber(avgLengthM) : 0,
      earthworkCum,
      saplingsSlipsCount: parseSwcNonNegativeInt(saplingsSlipsCount),
      areaTreatedHa: parseSwcNonNegativeNumber(areaTreatedHa),
      beforeWorkPhoto,
      beforeWorkPhotoGps,
      beforeWorkPhotoCapturedAt,
      duringWorkPhoto,
      duringWorkPhotoGps,
      duringWorkPhotoCapturedAt,
      afterWorkPhoto,
      afterWorkPhotoGps,
      afterWorkPhotoCapturedAt,
      remarks: remarks.trim(),
      createdAt: editId
        ? swcWorks.find((r) => r.id === editId)?.createdAt || new Date().toISOString()
        : new Date().toISOString(),
    };

    setSaving(true);
    try {
      if (editId) {
        await onUpdate(record);
        setFormSuccess('Soil & Water Conservation (SWC) Work record updated successfully.');
      } else {
        await onAdd(record);
        setFormSuccess('Soil & Water Conservation (SWC) Work record saved successfully.');
      }
      resetForm(true);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save SWC Work record.');
    } finally {
      setSaving(false);
    }
  };

  // Filtered table records & KPI totals
  const villageOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of swcWorks) {
      if (r.village) s.add(r.village);
    }
    return Array.from(s).sort();
  }, [swcWorks]);

  const filteredRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return swcWorks.filter((r) => {
      if (villageFilter !== 'ALL' && r.village !== villageFilter) return false;
      if (ownershipFilter !== 'ALL' && r.ownership !== ownershipFilter) return false;
      if (categoryFilter !== 'ALL' && r.swcWorkCategory !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && r.workStatus !== statusFilter) return false;
      if (!q) return true;
      return [
        r.beneficiaryName,
        r.familyUniqueId,
        r.memberUniqueId,
        r.khasraNumber,
        r.swcWorkCategory,
        r.activityWork,
        r.ownership,
        r.ownershipOtherName,
        r.village,
        r.workStatus,
        r.workYear,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [swcWorks, tableSearch, villageFilter, ownershipFilter, categoryFilter, statusFilter]);

  const tableTotals = useMemo(() => {
    let totalEarthworkCum = 0;
    let totalAreaTreatedHa = 0;
    let totalSaplings = 0;
    let totalActual = 0;
    let totalEstimated = 0;
    let totalContrib = 0;
    let completedCount = 0;
    for (const r of filteredRecords) {
      totalEarthworkCum += parseSwcNonNegativeNumber(r.earthworkCum);
      totalAreaTreatedHa += parseSwcNonNegativeNumber(r.areaTreatedHa);
      totalSaplings += parseSwcNonNegativeInt(r.saplingsSlipsCount);
      totalActual += parseSwcNonNegativeNumber(r.totalActualExpenses);
      totalEstimated += parseSwcNonNegativeNumber(r.estimatedCost);
      totalContrib += parseSwcNonNegativeNumber(r.totalContribution);
      if (String(r.workStatus || '').toLowerCase() === 'completed') completedCount += 1;
    }
    return {
      count: filteredRecords.length,
      completedCount,
      totalEarthworkCum,
      totalAreaTreatedHa,
      totalSaplings,
      totalActual,
      totalEstimated,
      totalContrib,
    };
  }, [filteredRecords]);

  const detailedSwcRows = useMemo(() => {
    return filteredRecords.map((r, idx) => {
      const ew = parseSwcNonNegativeNumber(r.earthworkCum);
      const beforeAtt = parseTempFormAttachment(r.beforeWorkPhoto);
      const duringAtt = parseTempFormAttachment(r.duringWorkPhoto);
      const afterAtt = parseTempFormAttachment(r.afterWorkPhoto);
      const cells: Record<string, string | number> = {
        'S.No': idx + 1,
        'Record ID': r.id || '',
        Organization: r.organizationName || '',
        Project: r.projectName || '',
        'Office Level': r.officeLevelType || '',
        'Office Name': r.officeName || '',
        State: r.stateName || '',
        District: r.districtName || '',
        Tehsil: r.tehsilName || '',
        Block: r.blockName || '',
        Cluster: r.cluster || r.clusterName || '',
        'Gram Panchayat': r.gramPanchayat || '',
        Village: r.village || r.villageName || '',
        Ownership: r.ownership || '',
        'Other Ownership Name': r.ownershipOtherName || '',
        'Family Unique ID': r.familyUniqueId || '',
        'Member Unique ID': r.memberUniqueId || '',
        'Beneficiary Name': r.beneficiaryName || '',
        'Father / Husband Name': r.fatherHusbandName || '',
        Gender: r.gender || '',
        'Aadhaar Number': r.aadhaarNumber || '',
        'Mobile Number': r.mobileNumber || '',
        'Khasra / Survey Number': r.khasraNumber || '',
        'Total Area (ha)': parseSwcNonNegativeNumber(r.totalAreaHa),
        'SWC Work Category': r.swcWorkCategory || '',
        'Activity / Work': r.activityWork || '',
        'Type of Work': r.typeOfWork || '',
        'Work Status': r.workStatus || '',
        'Year of Work': r.workYear || '',
        'Month of Work': r.workMonth || '',
        'Work Starting Date': r.workStartingDate || '',
        'Work End Date': r.workEndDate || '',
        'Work Site GPS (Lat/Long)': r.gpsCoordinates || '',
        'Has Dimensions?': r.hasDimensions || 'No',
        'No. of Units': parseSwcNonNegativeNumber(r.numUnits),
        'Avg Width (m)': parseSwcNonNegativeNumber(r.avgWidthM),
        'Avg Height / Depth (m)': parseSwcNonNegativeNumber(r.avgHeightDepthM),
        'Avg Length (m)': parseSwcNonNegativeNumber(r.avgLengthM),
        'Earth Work (m³)': Number(ew.toFixed(2)),
        'Saplings / Slips Count': parseSwcNonNegativeInt(r.saplingsSlipsCount),
        'Area Treated (ha)': parseSwcNonNegativeNumber(r.areaTreatedHa),
        'Estimated Cost (INR)': parseSwcNonNegativeNumber(r.estimatedCost),
        'Total Actual Expenses (INR)': parseSwcNonNegativeNumber(r.totalActualExpenses),
        'Cash Contribution (INR)': parseSwcNonNegativeNumber(r.cashContribution),
        'Kind / Shramdan Contribution (INR)': parseSwcNonNegativeNumber(r.kindShramdanContribution),
        'Total Contribution (INR)': parseSwcNonNegativeNumber(r.totalContribution),
        'Before Work Photo': beforeAtt ? 'Attached' : 'Not Uploaded',
        'Before Photo GPS': r.beforeWorkPhotoGps || '',
        'Before Photo Captured At': formatPhotoTimestamp(r.beforeWorkPhotoCapturedAt),
        'During Work Photo': duringAtt ? 'Attached' : 'Not Uploaded',
        'During Photo GPS': r.duringWorkPhotoGps || '',
        'During Photo Captured At': formatPhotoTimestamp(r.duringWorkPhotoCapturedAt),
        'After Work Photo': afterAtt ? 'Attached' : 'Not Uploaded',
        'After Photo GPS': r.afterWorkPhotoGps || '',
        'After Photo Captured At': formatPhotoTimestamp(r.afterWorkPhotoCapturedAt),
        Remarks: r.remarks || '',
        'Entry Date': r.entryDate || '',
        'Entry Month': r.month || '',
        'Created By': r.createdByEmail || '',
        Role: r.role || '',
        'Created At': formatPhotoTimestamp(r.createdAt),
      };
      return { record: r, cells, beforeAtt, duringAtt, afterAtt };
    });
  }, [filteredRecords]);

  const handleExportDetailedCSV = () => {
    const orderedColumns = SWC_DETAILED_COLUMN_GROUPS.flatMap((g) => g.columns);
    onExportCSV(
      detailedSwcRows.map(({ cells }) => {
        const row: Record<string, string | number> = {};
        for (const col of orderedColumns) {
          row[col] = cells[col] ?? '';
        }
        return row;
      }),
      'SWC_Works_Detailed_View'
    );
  };

  const handleExport = () => {
    onExportCSV(
      filteredRecords.map((r) => {
        const ew = parseSwcNonNegativeNumber(r.earthworkCum);
        return {
          Organization: r.organizationName || '',
          Project: r.projectName || '',
          State: r.stateName || '',
          District: r.districtName || '',
          Tehsil: r.tehsilName || '',
          Block: r.blockName || '',
          Cluster: r.cluster || r.clusterName || '',
          'Gram Panchayat': r.gramPanchayat || '',
          Village: r.village || '',
          Ownership: r.ownership || '',
          'Other Ownership Name': r.ownershipOtherName || '',
          'Family Unique ID': r.familyUniqueId || '',
          'Member Unique ID': r.memberUniqueId || '',
          'Beneficiary Name': r.beneficiaryName || '',
          'Father / Husband Name': r.fatherHusbandName || '',
          Gender: r.gender || '',
          'Aadhaar Number': r.aadhaarNumber || '',
          'Mobile Number': r.mobileNumber || '',
          'Khasra / Survey Number': r.khasraNumber || '',
          'Total Area (ha)': parseSwcNonNegativeNumber(r.totalAreaHa),
          'SWC Work Category': r.swcWorkCategory || '',
          'Activity / Work': r.activityWork || '',
          'Type of Work': r.typeOfWork || '',
          'Work Status': r.workStatus || '',
          'Year of Work': r.workYear || '',
          'Month of Work': r.workMonth || '',
          'Work Starting Date': r.workStartingDate || '',
          'Work End Date': r.workEndDate || '',
          'Work Site Lat / Long': r.gpsCoordinates || '',
          'Estimated Cost (INR)': parseSwcNonNegativeNumber(r.estimatedCost),
          'Total Actual Expenses (INR)': parseSwcNonNegativeNumber(r.totalActualExpenses),
          'Cash Contribution (INR)': parseSwcNonNegativeNumber(r.cashContribution),
          'Kind / Shramdan Contribution (INR)': parseSwcNonNegativeNumber(r.kindShramdanContribution),
          'Total Contribution (INR)': parseSwcNonNegativeNumber(r.totalContribution),
          'Has Dimensions?': r.hasDimensions || 'No',
          'No. of Units': parseSwcNonNegativeNumber(r.numUnits),
          'Avg Width (m)': parseSwcNonNegativeNumber(r.avgWidthM),
          'Avg Height / Depth (m)': parseSwcNonNegativeNumber(r.avgHeightDepthM),
          'Avg Length (m)': parseSwcNonNegativeNumber(r.avgLengthM),
          'Earth Work (m3)': Number(ew.toFixed(2)),
          'Saplings / Slips Count': parseSwcNonNegativeInt(r.saplingsSlipsCount),
          'Area Treated (ha)': parseSwcNonNegativeNumber(r.areaTreatedHa),
          'Before Work Photo': r.beforeWorkPhoto
            ? `Attached${r.beforeWorkPhotoGps ? ` (${r.beforeWorkPhotoGps})` : ''}`
            : 'Not Uploaded',
          'During Work Photo': r.duringWorkPhoto
            ? `Attached${r.duringWorkPhotoGps ? ` (${r.duringWorkPhotoGps})` : ''}`
            : 'Not Uploaded',
          'After Work Photo': r.afterWorkPhoto
            ? `Attached${r.afterWorkPhotoGps ? ` (${r.afterWorkPhotoGps})` : ''}`
            : 'Not Uploaded',
          Remarks: r.remarks || '',
          'Entry Date': r.entryDate || '',
        };
      }),
      'SWC_Works_Records'
    );
  };

  const renderPhotoSlot = (
    slot: PhotoSlotKey,
    title: string,
    subtitle: string,
    serialized: string,
    gps: string,
    capturedAt: string,
    cameraRef: React.RefObject<HTMLInputElement | null>,
    fileRef: React.RefObject<HTMLInputElement | null>
  ) => {
    const parsed = parseTempFormAttachment(serialized);
    const isBusy = uploadingPhotoSlot === slot;
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 flex flex-col justify-between">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-800">{title}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
            </div>
            {parsed && (
              <button
                type="button"
                onClick={() => clearPhoto(slot)}
                className="p-1 rounded-md text-rose-600 hover:bg-rose-50 transition"
                title="Remove photo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {parsed ? (
            <div className="mt-2.5 space-y-2">
              <button
                type="button"
                onClick={() =>
                  setLightboxPhoto({
                    title,
                    attachment: parsed,
                    gps,
                    capturedAt,
                  })
                }
                className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white hover:opacity-95 transition"
              >
                <img
                  src={parsed.dataUrl}
                  alt={title}
                  className="w-full h-36 object-cover"
                />
              </button>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-600">
                <span className="truncate max-w-[160px] font-medium" title={parsed.name}>
                  {parsed.name} · {formatFileSize(parsed.size)}
                </span>
                {gps && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-mono font-semibold">
                    <MapPin className="w-2.5 h-2.5" />
                    {gps}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-2.5 h-28 rounded-lg border-2 border-dashed border-slate-300 bg-white/80 flex flex-col items-center justify-center gap-1 text-slate-400">
              <ImageIcon className="w-6 h-6" />
              <span className="text-[11px]">No geo-tagged photo attached</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              e.target.value = '';
              void handlePhotoUpload(slot, f);
            }}
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              e.target.value = '';
              void handlePhotoUpload(slot, f);
            }}
          />
          <button
            type="button"
            disabled={isBusy}
            onClick={() => cameraRef.current?.click()}
            className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{isBusy ? 'Processing...' : 'Take Photo'}</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileRef.current?.click()}
            className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {!hideEntryForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
        >
          {/* Form Banner */}
          <div className="px-5 py-4 bg-gradient-to-r from-[#0F2A56] to-[#1E4B8F] text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-sky-300" />
                <h3 className="text-base font-bold tracking-tight">
                  Soil &amp; Water Conservation (SWC) Works
                </h3>
              </div>
              <p className="text-xs text-sky-100/90 mt-0.5">
                Watershed Development — Area Treatment, Drainage Line Treatment (DLT) &amp; Biological / Vegetative Measures
              </p>
            </div>
            {editId && (
              <span className="px-2.5 py-1 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-100 text-[11px] font-semibold">
                Editing Record #{editId}
              </span>
            )}
          </div>

          <div className="p-5 space-y-6">
            {formError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}
            {formSuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{formSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFormSuccess(null)}
                  className="text-emerald-700 hover:bg-emerald-100 rounded p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 1. Organizations, Projects & Geographic Hierarchy */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <span>1. Organizations, Projects &amp; Geographic Hierarchy</span>
                <span className="text-red-600">*</span>
              </h5>

              <ProjectGeoLinkSelector
                value={projectGeo}
                onChange={setProjectGeo}
                showVillage
                showGramPanchayat
                headerClassName="bg-[#C6D9FC] border border-[#B2CAFA] rounded-lg px-3 py-2"
                requiredFields={{
                  organizationId: true,
                  projectId: true,
                  stateName: true,
                  districtName: true,
                  tehsilName: true,
                  blockName: true,
                  clusterName: true,
                  gramPanchayat: true,
                  villageName: true,
                }}
              />
            </div>

            {/* 2. Ownership & Beneficiary Identification */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                <span>2. Ownership &amp; Beneficiary / Site Identification</span>
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <ManagedDropdown
                    fieldKey="swc_ownership"
                    label="Ownership"
                    value={ownership}
                    onChange={(next) => setOwnership(next)}
                    defaultOptions={[...SWC_OWNERSHIP_OPTIONS]}
                    required
                  />
                  {!isIndividual && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Family ID, Member ID &amp; Aadhaar are optional for {ownership}.
                    </p>
                  )}
                </div>

                {isOtherOwnership && (
                  <div className="md:col-span-2">
                    <label className={labelCls}>
                      Specify Other Ownership Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={ownershipOtherName}
                      onChange={(e) => setOwnershipOtherName(e.target.value)}
                      placeholder="Enter SHG / Committee / Trust / Institution name"
                      className={inputCls}
                      required
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-700" />
                    <span className="text-xs font-bold text-emerald-950">
                      Link Beneficiary Register (Auto-fetches Father/Husband, Gender, Aadhaar, Mobile, Khasra &amp; Area)
                    </span>
                  </div>
                  <div className="w-full sm:w-80">
                    <select
                      value={memberUniqueId}
                      onChange={(e) => {
                        const chosenId = e.target.value;
                        if (!chosenId) {
                          clearLinkedBeneficiary();
                          return;
                        }
                        const matched = beneficiaryByUniqueId.get(chosenId.trim().toLowerCase());
                        if (matched) handleBeneficiarySelect(matched);
                      }}
                      className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                    >
                      <option value="">
                        -- Quick Select Beneficiary ({scopedBeneficiaries.length}) --
                      </option>
                      {scopedBeneficiaries.map((b) => (
                        <option key={b.id} value={b.uniqueId}>
                          #{b.uniqueId} — {b.name}
                          {b.fatherHusbandName ? ` (S/O, W/O: ${b.fatherHusbandName})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <BeneficiarySearchSelect
                  beneficiaries={beneficiaries}
                  onSelect={handleBeneficiarySelect}
                  selectedUniqueId={memberUniqueId}
                  selectedName={beneficiaryName}
                  onClear={clearLinkedBeneficiary}
                  geoFilter={projectGeo}
                  label="Search & Link from Beneficiary Register"
                  required={false}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className={labelCls}>
                      Family Unique ID{' '}
                      {isIndividual ? (
                        <span className="text-rose-600">*</span>
                      ) : (
                        <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={familyUniqueId}
                      readOnly={Boolean(linkedBeneficiary)}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setFamilyUniqueId(e.target.value);
                      }}
                      placeholder="Family Unique ID"
                      className={`${linkedBeneficiary ? readOnlyCls : inputCls} font-mono`}
                      required={isIndividual}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>
                      Member Unique ID{' '}
                      {isIndividual ? (
                        <span className="text-rose-600">*</span>
                      ) : (
                        <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={memberUniqueId}
                      readOnly={Boolean(linkedBeneficiary)}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        const val = e.target.value;
                        setMemberUniqueId(val);
                        const matched = beneficiaryByUniqueId.get(val.trim().toLowerCase());
                        if (matched) handleBeneficiarySelect(matched);
                      }}
                      placeholder="Member Unique ID"
                      className={`${linkedBeneficiary ? readOnlyCls : inputCls} font-mono`}
                      required={isIndividual}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Beneficiary Name</label>
                    <input
                      type="text"
                      value={linkedBeneficiary ? linkedBeneficiary.name || '' : beneficiaryName}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setBeneficiaryName(e.target.value);
                      }}
                      readOnly={Boolean(linkedBeneficiary)}
                      placeholder="Auto-fetched or enter manually"
                      className={linkedBeneficiary ? readOnlyCls : inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Father / Husband Name (Auto-fetch)</label>
                    <input
                      type="text"
                      value={
                        linkedBeneficiary
                          ? linkedBeneficiary.fatherHusbandName || ''
                          : fatherHusbandName
                      }
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setFatherHusbandName(e.target.value);
                      }}
                      readOnly={Boolean(linkedBeneficiary)}
                      placeholder="Auto-fetched"
                      className={linkedBeneficiary ? readOnlyCls : inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Gender (Auto-fetch)</label>
                    <input
                      type="text"
                      value={linkedBeneficiary ? linkedBeneficiary.gender || '' : gender}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setGender(e.target.value);
                      }}
                      readOnly={Boolean(linkedBeneficiary)}
                      placeholder="Auto-fetched"
                      className={linkedBeneficiary ? readOnlyCls : inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>
                      Aadhaar Number{' '}
                      {isIndividual ? (
                        <span className="text-rose-600">*</span>
                      ) : (
                        <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={linkedBeneficiary ? linkedBeneficiary.aadhaarNo || '' : aadhaarNumber}
                      readOnly={Boolean(linkedBeneficiary)}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setAadhaarNumber(e.target.value.replace(/[^\d\s]/g, '').slice(0, 16));
                      }}
                      placeholder="Auto-fetched 12-digit Aadhaar"
                      className={`${linkedBeneficiary ? readOnlyCls : inputCls} font-mono`}
                      required={isIndividual}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Mobile Number (Auto-fetch)</label>
                    <input
                      type="text"
                      inputMode="tel"
                      value={linkedBeneficiary ? linkedBeneficiary.mobileNo || '' : mobileNumber}
                      readOnly={Boolean(linkedBeneficiary)}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setMobileNumber(e.target.value.replace(/[^\d+\-\s]/g, '').slice(0, 16));
                      }}
                      placeholder="Auto-fetched mobile number"
                      className={`${linkedBeneficiary ? readOnlyCls : inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Khasra / Survey Number (Auto-fetch Dropdown)</label>
                    {!khasraCustomMode && khasraOptions.length > 0 ? (
                      <select
                        value={
                          khasraOptions.some((o) => o.khasra === khasraNumber)
                            ? khasraNumber
                            : ''
                        }
                        onChange={(e) => handleKhasraDropdownChange(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">-- Select Khasra / Survey No. --</option>
                        {khasraOptions.map((o) => (
                          <option key={o.khasra} value={o.khasra}>
                            {o.khasra}
                            {o.totalAreaHa > 0 ? ` (${Number(o.totalAreaHa.toFixed(4))} ha)` : ''}
                            {o.farmerName ? ` — ${o.farmerName}` : ''}
                          </option>
                        ))}
                        <option value="__CUSTOM__">+ Enter Custom Khasra No.</option>
                      </select>
                    ) : (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={khasraNumber}
                          onChange={(e) => setKhasraNumber(e.target.value)}
                          placeholder="Enter Khasra / Survey No."
                          className={inputCls}
                        />
                        {khasraOptions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setKhasraCustomMode(false)}
                            className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[10px] font-semibold text-slate-600 shrink-0"
                          >
                            List
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className={labelCls}>Total Area (ha) (Auto-fetch Dropdown)</label>
                    {!areaCustomMode && areaOptions.length > 0 ? (
                      <select
                        value={
                          areaOptions.some((o) => o.value === totalAreaHa)
                            ? totalAreaHa
                            : ''
                        }
                        onChange={(e) => {
                          if (e.target.value === '__CUSTOM__') {
                            setAreaCustomMode(true);
                          } else {
                            setTotalAreaHa(e.target.value);
                          }
                        }}
                        className={inputCls}
                      >
                        <option value="">-- Select Total Area (ha) --</option>
                        {areaOptions.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                        <option value="__CUSTOM__">+ Enter Custom Area (ha)</option>
                      </select>
                    ) : (
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min="0"
                          step="0.0001"
                          value={totalAreaHa}
                          onChange={(e) => setTotalAreaHa(e.target.value)}
                          placeholder="0.00"
                          className={inputCls}
                        />
                        {areaOptions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setAreaCustomMode(false)}
                            className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[10px] font-semibold text-slate-600 shrink-0"
                          >
                            List
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. SWC Work Category, Activity, Schedule & GPS */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <Layers className="w-3.5 h-3.5 text-sky-700" />
                <span>3. SWC Work Category, Activity, Schedule &amp; GPS Location</span>
              </h5>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>
                    SWC Work Category <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={swcWorkCategory}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className={inputCls}
                    required
                  >
                    {SWC_WORK_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>
                    Activity / Work ({swcWorkCategory === 'Area Treatment' ? 'Area' : swcWorkCategory === 'Drainage Line Treatment (DLT)' ? 'DLT' : 'Biological'}){' '}
                    <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={activityWork}
                    onChange={(e) => setActivityWork(e.target.value)}
                    className={inputCls}
                    required
                  >
                    <option value="">-- Select Activity / Work --</option>
                    {activityOptions.map((act) => (
                      <option key={act} value={act}>
                        {act}
                      </option>
                    ))}
                  </select>
                </div>

                <ManagedDropdown
                  fieldKey="swc_type_of_work"
                  label="Type of Work"
                  value={typeOfWork}
                  onChange={setTypeOfWork}
                  defaultOptions={[...SWC_TYPE_OF_WORK_OPTIONS]}
                  required
                />
                <ManagedDropdown
                  fieldKey="swc_work_status"
                  label="Work Status"
                  value={workStatus}
                  onChange={setWorkStatus}
                  defaultOptions={[...SWC_WORK_STATUS_OPTIONS]}
                  required
                />
                <ManagedDropdown
                  fieldKey="swc_work_year"
                  label="Year of Work"
                  value={workYear}
                  onChange={handleWorkYearChange}
                  defaultOptions={[...SWC_YEAR_OPTIONS]}
                />
                <ManagedDropdown
                  fieldKey="swc_work_month"
                  label="Month of Work"
                  value={workMonth}
                  onChange={handleWorkMonthChange}
                  defaultOptions={[...SWC_MONTH_OPTIONS]}
                />
                <div>
                  <label className={labelCls}>Work Starting Date</label>
                  <input
                    type="date"
                    value={workStartingDate}
                    onChange={(e) => handleWorkStartingDateChange(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Work End Date</label>
                  <input
                    type="date"
                    min={workStartingDate || undefined}
                    value={workEndDate}
                    onChange={(e) => handleWorkEndDateChange(e.target.value)}
                    className={`${inputCls} ${dateValidationError ? 'border-rose-400 focus:ring-rose-500' : ''}`}
                  />
                  {dateValidationError && (
                    <p className="text-[11px] font-medium text-rose-700 mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{dateValidationError}</span>
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className={labelCls}>Work Site Latitude &amp; Longitude</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={gpsCoordinates}
                      onChange={(e) => setGpsCoordinates(e.target.value)}
                      placeholder="e.g., 22.598712, 80.371245"
                      className={`${inputCls} font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => void handleCaptureGps()}
                      title="Capture current GPS coordinates"
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
                    >
                      <Compass className="w-4 h-4" />
                      <span>Capture GPS</span>
                    </button>
                  </div>
                  {gpsNotice && <p className="text-[11px] text-amber-700 mt-1">{gpsNotice}</p>}
                </div>
              </div>
            </div>

            {/* 4. Cost, Expenses & Beneficiary Contribution */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <IndianRupee className="w-3.5 h-3.5 text-emerald-700" />
                <span>4. Cost, Expenses &amp; Beneficiary Contribution (₹)</span>
              </h5>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label className={labelCls}>Estimated Cost (Amount ₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={estimatedCost}
                    onChange={(e) => setEstimatedCost(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Total Actual Expenses (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={totalActualExpenses}
                    onChange={(e) => setTotalActualExpenses(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Cash Contribution (Amount ₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashContribution}
                    onChange={(e) => setCashContribution(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Kind / Shramdan Contribution (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={kindShramdanContribution}
                    onChange={(e) => setKindShramdanContribution(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Total Contribution (₹) — Auto</label>
                  <div className="px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-900 font-mono">
                    ₹ {formatSwcCurrency(totalContribution)}
                  </div>
                </div>
              </div>
            </div>

            {/* 5. Dimensions, Earth Work & Area Treated */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <Ruler className="w-3.5 h-3.5 text-indigo-700" />
                <span>5. Dimensions, Earth Work &amp; Area Treated</span>
              </h5>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>
                    Has Dimensions? <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={hasDimensions}
                    onChange={(e) => setHasDimensions(e.target.value)}
                    className={inputCls}
                  >
                    {SWC_HAS_DIMENSIONS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {isBiological && (
                    <p className="text-[11px] text-emerald-700 mt-1">
                      Defaulted to &ldquo;No&rdquo; for Biological / Vegetative Measures.
                    </p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Area Treated (ha)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={areaTreatedHa}
                    onChange={(e) => setAreaTreatedHa(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>

                {isBiological && (
                  <div className="sm:col-span-2">
                    <label className={labelCls}>
                      <span className="inline-flex items-center gap-1">
                        <Sprout className="w-3.5 h-3.5 text-emerald-600" />
                        Saplings / Slips Count (Optional)
                      </span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={saplingsSlipsCount}
                      onChange={(e) => setSaplingsSlipsCount(e.target.value)}
                      placeholder="Enter number of saplings / grass slips planted"
                      className={inputCls}
                    />
                  </div>
                )}
              </div>

              {hasDimensions === 'Yes' && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className={labelCls}>No. of Units</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={numUnits}
                        onChange={(e) => setNumUnits(e.target.value)}
                        placeholder="0"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Average Width (meter)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={avgWidthM}
                        onChange={(e) => setAvgWidthM(e.target.value)}
                        placeholder="0.00"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Average Height / Depth (meter)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={avgHeightDepthM}
                        onChange={(e) => setAvgHeightDepthM(e.target.value)}
                        placeholder="0.00"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Average Length (meter)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={avgLengthM}
                        onChange={(e) => setAvgLengthM(e.target.value)}
                        placeholder="0.00"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3 max-w-xs">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
                      Earth Work (Cubic Meter)
                    </div>
                    <div className="text-lg font-extrabold text-sky-950 font-mono mt-0.5">
                      {formatSwcEarthwork(earthworkCum)} m³
                    </div>
                    <div className="text-[10px] text-sky-700">
                      Units × Width × Height/Depth × Length (2 dec)
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 6. Geo-tagged Photos */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <Camera className="w-3.5 h-3.5 text-blue-700" />
                <span>6. Geo-Tagged Work Photos (Before / During / After)</span>
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {renderPhotoSlot(
                  'before',
                  'Before Work Photo (Geo-tagged)',
                  'Site condition before starting work',
                  beforeWorkPhoto,
                  beforeWorkPhotoGps,
                  beforeWorkPhotoCapturedAt,
                  beforeCameraRef,
                  beforeFileRef
                )}
                {renderPhotoSlot(
                  'during',
                  'During Work / Progress Photo (Optional)',
                  'Execution progress photo (geo-tagged)',
                  duringWorkPhoto,
                  duringWorkPhotoGps,
                  duringWorkPhotoCapturedAt,
                  duringCameraRef,
                  duringFileRef
                )}
                {renderPhotoSlot(
                  'after',
                  'After Work Photo (Geo-tagged)',
                  'Completed SWC work photo (geo-tagged)',
                  afterWorkPhoto,
                  afterWorkPhotoGps,
                  afterWorkPhotoCapturedAt,
                  afterCameraRef,
                  afterFileRef
                )}
              </div>

              <div>
                <label className={labelCls}>Remarks (Optional)</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Any field observation, treatment details, or survival/maintenance notes..."
                  className={inputCls}
                />
              </div>
            </div>

            {/* Submit Actions */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => resetForm(true)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Form</span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {saving ? 'Saving...' : editId ? 'Update SWC Record' : 'Save SWC Record'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Saved Records Table with Before/After side-by-side thumbnails */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Saved SWC Works ({tableTotals.count})
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Completed: {tableTotals.completedCount} · Total Earth Work:{' '}
                  {formatSwcEarthwork(tableTotals.totalEarthworkCum)} m³ · Total Area Treated:{' '}
                  {formatSwcAreaHa(tableTotals.totalAreaTreatedHa)} ha
                  {tableTotals.totalSaplings > 0
                    ? ` · Saplings / Slips: ${tableTotals.totalSaplings.toLocaleString('en-IN')}`
                    : ''}
                </p>
                <p className="text-[11px] text-slate-500">
                  Estimated: ₹{formatSwcCurrency(tableTotals.totalEstimated)} · Actual Expenses: ₹
                  {formatSwcCurrency(tableTotals.totalActual)} · Total Contribution: ₹
                  {formatSwcCurrency(tableTotals.totalContrib)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                <div
                  className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs font-semibold"
                  role="group"
                  aria-label="SWC Works table view mode"
                >
                  <button
                    type="button"
                    onClick={() => setTableViewMode('summary')}
                    aria-pressed={tableViewMode === 'summary'}
                    className={`px-2.5 py-1 rounded-md transition inline-flex items-center gap-1.5 ${
                      tableViewMode === 'summary'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Summary View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableViewMode('detailed')}
                    aria-pressed={tableViewMode === 'detailed'}
                    className={`px-2.5 py-1 rounded-md transition inline-flex items-center gap-1.5 ${
                      tableViewMode === 'detailed'
                        ? 'bg-blue-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Detailed View</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={
                    tableViewMode === 'detailed' ? handleExportDetailedCSV : handleExport
                  }
                  disabled={filteredRecords.length === 0}
                  className={`px-3 py-1.5 rounded-lg disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                    tableViewMode === 'detailed'
                      ? 'bg-blue-700 hover:bg-blue-800'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {tableViewMode === 'detailed' ? 'Download Detailed CSV' : 'Export CSV'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Search beneficiary, ID, khasra, activity..."
                    className="pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 w-60 focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={villageFilter}
                onChange={(e) => setVillageFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="ALL">All Villages</option>
                {villageOptions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={ownershipFilter}
                onChange={(e) => setOwnershipFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="ALL">All Ownership</option>
                {SWC_OWNERSHIP_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="ALL">All Categories</option>
                {SWC_WORK_CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="ALL">All Statuses</option>
                {SWC_WORK_STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {tableViewMode === 'detailed' ? (
            <div className="overflow-x-auto max-h-[68vh]">
              <table className="w-max min-w-full text-[11px] text-left border-collapse">
                <thead className="sticky top-0 z-20">
                  <tr>
                    {SWC_DETAILED_COLUMN_GROUPS.map((group) => (
                      <th
                        key={group.groupLabel}
                        colSpan={group.columns.length}
                        className={`px-3 py-2 text-center font-bold uppercase tracking-wider text-[10px] border-b border-r border-slate-300 whitespace-nowrap ${group.headerClass}`}
                      >
                        {group.groupLabel}
                      </th>
                    ))}
                    <th
                      rowSpan={2}
                      className="px-3 py-2 text-center font-bold uppercase tracking-wider text-[10px] border-b border-l border-slate-300 bg-slate-200 text-slate-900 sticky right-0 z-30 whitespace-nowrap"
                    >
                      Actions
                    </th>
                  </tr>
                  <tr>
                    {SWC_DETAILED_COLUMN_GROUPS.flatMap((group) =>
                      group.columns.map((col) => (
                        <th
                          key={col}
                          className={`px-2.5 py-2 font-semibold border-b border-r border-slate-200 whitespace-nowrap ${group.subHeaderClass}`}
                        >
                          {col}
                        </th>
                      ))
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {detailedSwcRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={
                          SWC_DETAILED_COLUMN_GROUPS.reduce(
                            (sum, g) => sum + g.columns.length,
                            0
                          ) + 1
                        }
                        className="py-10 text-center text-slate-400 text-xs"
                      >
                        No Soil &amp; Water Conservation (SWC) Work records found.
                      </td>
                    </tr>
                  ) : (
                    detailedSwcRows.map(
                      ({ record: rec, cells, beforeAtt, duringAtt, afterAtt }, rowIdx) => {
                        const canEditRow = canEditRecordForProfile(profile, rec, 'swcWork');
                        const rowBg = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60';
                        const stickyBg = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
                        const statusBadge =
                          rec.workStatus === 'Completed'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : rec.workStatus === 'In Progress'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : rec.workStatus === 'Under Repair'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200';

                        const renderDetailedCell = (col: string) => {
                          if (col === 'Work Status') {
                            return rec.workStatus ? (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusBadge}`}
                              >
                                {rec.workStatus}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            );
                          }
                          if (
                            col === 'Before Work Photo' ||
                            col === 'During Work Photo' ||
                            col === 'After Work Photo'
                          ) {
                            const att =
                              col === 'Before Work Photo'
                                ? beforeAtt
                                : col === 'During Work Photo'
                                  ? duringAtt
                                  : afterAtt;
                            const gps =
                              col === 'Before Work Photo'
                                ? rec.beforeWorkPhotoGps
                                : col === 'During Work Photo'
                                  ? rec.duringWorkPhotoGps
                                  : rec.afterWorkPhotoGps;
                            const capturedAt =
                              col === 'Before Work Photo'
                                ? rec.beforeWorkPhotoCapturedAt
                                : col === 'During Work Photo'
                                  ? rec.duringWorkPhotoCapturedAt
                                  : rec.afterWorkPhotoCapturedAt;
                            if (!att) {
                              return <span className="text-slate-400">Not Uploaded</span>;
                            }
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    title: col,
                                    attachment: att,
                                    gps,
                                    capturedAt,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 text-indigo-700 hover:text-indigo-900 font-semibold underline decoration-dotted"
                              >
                                <img
                                  src={att.dataUrl}
                                  alt={col}
                                  className="w-6 h-6 rounded object-cover border border-slate-300 shrink-0"
                                />
                                <span>View</span>
                              </button>
                            );
                          }
                          const raw = cells[col];
                          if (raw === '' || raw === null || raw === undefined) {
                            return <span className="text-slate-300">—</span>;
                          }
                          if (
                            col === 'Estimated Cost (INR)' ||
                            col === 'Total Actual Expenses (INR)' ||
                            col === 'Cash Contribution (INR)' ||
                            col === 'Kind / Shramdan Contribution (INR)' ||
                            col === 'Total Contribution (INR)'
                          ) {
                            return `₹${formatSwcCurrency(Number(raw))}`;
                          }
                          if (col === 'Earth Work (m³)') {
                            return formatSwcEarthwork(Number(raw));
                          }
                          if (col === 'Total Area (ha)' || col === 'Area Treated (ha)') {
                            return formatSwcAreaHa(Number(raw));
                          }
                          if (col === 'Saplings / Slips Count') {
                            return Number(raw).toLocaleString('en-IN');
                          }
                          return String(raw);
                        };

                        const isNumericCol = (col: string) =>
                          col.includes('(INR)') ||
                          col.includes('(ha)') ||
                          col.includes('(m)') ||
                          col === 'Earth Work (m³)' ||
                          col === 'No. of Units' ||
                          col === 'Saplings / Slips Count' ||
                          col === 'S.No';

                        return (
                          <tr
                            key={rec.id}
                            className={`${rowBg} hover:bg-blue-50/40 transition-colors`}
                          >
                            {SWC_DETAILED_COLUMN_GROUPS.flatMap((group) =>
                              group.columns.map((col) => (
                                <td
                                  key={col}
                                  className={`px-2.5 py-2 border-r border-slate-200 ${
                                    col === 'Remarks'
                                      ? 'max-w-[260px] whitespace-normal break-words'
                                      : 'whitespace-nowrap'
                                  } ${
                                    isNumericCol(col) ? 'text-right font-mono' : ''
                                  } ${
                                    col === 'Activity / Work' || col === 'Beneficiary Name'
                                      ? 'font-semibold text-slate-900'
                                      : col === 'Earth Work (m³)'
                                        ? 'font-bold text-sky-900'
                                        : col === 'Total Contribution (INR)'
                                          ? 'font-semibold text-emerald-700'
                                          : col === 'Area Treated (ha)'
                                            ? 'font-semibold text-indigo-700'
                                            : col === 'Record ID' ||
                                                col === 'Family Unique ID' ||
                                                col === 'Member Unique ID' ||
                                                col === 'Aadhaar Number' ||
                                                col === 'Mobile Number' ||
                                                col === 'Khasra / Survey Number'
                                              ? 'font-mono text-slate-700'
                                              : 'text-slate-700'
                                  }`}
                                >
                                  {renderDetailedCell(col)}
                                </td>
                              ))
                            )}
                            <td
                              className={`px-2.5 py-1.5 text-center border-l border-slate-200 ${stickyBg} sticky right-0 z-10 whitespace-nowrap`}
                            >
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => setViewRecord(rec)}
                                  title="View full record"
                                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {canEditRow && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => populateForEdit(rec)}
                                      title="Edit record"
                                      className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(rec)}
                                      title="Delete record (Arithmetic CAPTCHA Protected)"
                                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <CaptchaLockIndicator size="xs" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      }
                    )
                  )}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#C6D9FC] text-slate-900 border-b border-slate-300">
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Category &amp; Activity</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Beneficiary / IDs</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Location &amp; Khasra</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Schedule &amp; Status</th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">Cost / Contrib (₹)</th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">Earthwork / Area / Saplings</th>
                  <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Before / After Photos</th>
                  <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400 text-xs">
                      No Soil &amp; Water Conservation (SWC) Work records found.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((rec) => {
                    const beforeAtt = parseTempFormAttachment(rec.beforeWorkPhoto);
                    const afterAtt = parseTempFormAttachment(rec.afterWorkPhoto);
                    const canEditRow = canEditRecordForProfile(profile, rec, 'swcWork');
                    const statusBadge =
                      rec.workStatus === 'Completed'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : rec.workStatus === 'In Progress'
                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                          : rec.workStatus === 'Under Repair'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200';
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/70 align-top">
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900">{rec.activityWork || '—'}</div>
                          <div className="text-[11px] text-slate-600">{rec.swcWorkCategory}</div>
                          <div className="text-[10px] text-slate-500">
                            {rec.ownership}
                            {rec.ownershipOtherName ? ` — ${rec.ownershipOtherName}` : ''} · {rec.typeOfWork}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-800">
                            {rec.beneficiaryName || '—'}
                          </div>
                          {(rec.familyUniqueId || rec.memberUniqueId) && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              Fam: {rec.familyUniqueId || '—'} · Mem: {rec.memberUniqueId || '—'}
                            </div>
                          )}
                          {rec.aadhaarNumber && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              Aadhaar: {rec.aadhaarNumber}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">{rec.village || '—'}</div>
                          <div className="text-[10px] text-slate-500">
                            {[rec.gramPanchayat, rec.blockName].filter(Boolean).join(', ') || '—'}
                          </div>
                          {rec.khasraNumber && (
                            <div className="text-[10px] text-slate-600 font-mono">
                              Khasra: {rec.khasraNumber}
                              {rec.totalAreaHa > 0 ? ` (${Number(rec.totalAreaHa.toFixed(4))} ha)` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusBadge}`}
                          >
                            {rec.workStatus}
                          </span>
                          <div className="text-[10px] text-slate-500 mt-1">
                            {[rec.workMonth, rec.workYear].filter(Boolean).join(' ') || '—'}
                          </div>
                          {(rec.workStartingDate || rec.workEndDate) && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              {rec.workStartingDate || '—'} → {rec.workEndDate || '—'}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono">
                          <div className="text-slate-800 font-semibold">
                            Act: ₹{formatSwcCurrency(rec.totalActualExpenses)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Est: ₹{formatSwcCurrency(rec.estimatedCost)}
                          </div>
                          <div className="text-[10px] text-emerald-700 font-semibold">
                            Contrib: ₹{formatSwcCurrency(rec.totalContribution)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono">
                          <div className="text-sky-900 font-bold">
                            {rec.hasDimensions === 'Yes'
                              ? `${formatSwcEarthwork(rec.earthworkCum)} m³`
                              : 'No Dim.'}
                          </div>
                          <div className="text-[11px] text-indigo-700 font-semibold">
                            Area: {formatSwcAreaHa(rec.areaTreatedHa)} ha
                          </div>
                          {rec.saplingsSlipsCount && Number(rec.saplingsSlipsCount) > 0 ? (
                            <div className="text-[10px] text-emerald-700 font-semibold">
                              Saplings: {Number(rec.saplingsSlipsCount).toLocaleString('en-IN')}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-center gap-1.5">
                            {beforeAtt ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    title: 'Before Work Photo',
                                    attachment: beforeAtt,
                                    gps: rec.beforeWorkPhotoGps,
                                    capturedAt: rec.beforeWorkPhotoCapturedAt,
                                  })
                                }
                                title="View Before Work Photo"
                                className="group relative w-11 h-11 rounded-md overflow-hidden border border-slate-300 bg-white shrink-0"
                              >
                                <img
                                  src={beforeAtt.dataUrl}
                                  alt="Before"
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute bottom-0 inset-x-0 bg-slate-900/70 text-[8px] font-bold text-white text-center leading-tight">
                                  BEF
                                </span>
                              </button>
                            ) : (
                              <div className="w-11 h-11 rounded-md border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-[8px] text-slate-400 shrink-0">
                                <span>BEF</span>
                                <span>—</span>
                              </div>
                            )}

                            {afterAtt ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    title: 'After Work Photo',
                                    attachment: afterAtt,
                                    gps: rec.afterWorkPhotoGps,
                                    capturedAt: rec.afterWorkPhotoCapturedAt,
                                  })
                                }
                                title="View After Work Photo"
                                className="group relative w-11 h-11 rounded-md overflow-hidden border border-emerald-300 bg-white shrink-0"
                              >
                                <img
                                  src={afterAtt.dataUrl}
                                  alt="After"
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute bottom-0 inset-x-0 bg-emerald-800/80 text-[8px] font-bold text-white text-center leading-tight">
                                  AFT
                                </span>
                              </button>
                            ) : (
                              <div className="w-11 h-11 rounded-md border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-[8px] text-slate-400 shrink-0">
                                <span>AFT</span>
                                <span>—</span>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewRecord(rec)}
                              title="View full record"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEditRow && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => populateForEdit(rec)}
                                  title="Edit record"
                                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(rec)}
                                  title="Delete record (Arithmetic CAPTCHA Protected)"
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {/* Record Detail Modal */}
      <RecordDetailModal
        isOpen={Boolean(viewRecord)}
        title="Soil & Water Conservation (SWC) Works"
        subtitle={
          viewRecord
            ? `${viewRecord.activityWork || viewRecord.swcWorkCategory} · ${viewRecord.village} · ${formatSwcEarthwork(viewRecord.earthworkCum)} m³`
            : undefined
        }
        record={viewRecord}
        onClose={() => setViewRecord(null)}
        onEdit={
          viewRecord
            ? () => {
                const target = viewRecord;
                setViewRecord(null);
                populateForEdit(target);
              }
            : undefined
        }
        canEdit={Boolean(
          viewRecord && canEditRecordForProfile(profile, viewRecord, 'swcWork')
        )}
      />

      {/* Photo Preview Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h5 className="text-sm font-bold text-slate-900">{lightboxPhoto.title}</h5>
                <p className="text-[11px] text-slate-500">
                  {lightboxPhoto.attachment.name}
                  {lightboxPhoto.gps ? ` · GPS: ${lightboxPhoto.gps}` : ''}
                  {lightboxPhoto.capturedAt
                    ? ` · ${new Date(lightboxPhoto.capturedAt).toLocaleString()}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadTempFormAttachment(lightboxPhoto.attachment)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center">
              <img
                src={lightboxPhoto.attachment.dataUrl}
                alt={lightboxPhoto.title}
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Arithmetic CAPTCHA Delete Guard Modal */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete SWC Work Record"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.activityWork || deleteTarget.swcWorkCategory} — ${deleteTarget.village || '—'}`
            : ''
        }
        itemSublabel={
          deleteTarget
            ? [
                deleteTarget.beneficiaryName
                  ? `Beneficiary: ${deleteTarget.beneficiaryName}`
                  : null,
                deleteTarget.khasraNumber
                  ? `Khasra: ${deleteTarget.khasraNumber}`
                  : null,
                deleteTarget.workStatus ? `Status: ${deleteTarget.workStatus}` : null,
                `Actual: ₹${formatSwcCurrency(deleteTarget.totalActualExpenses)}`,
                deleteTarget.hasDimensions === 'Yes'
                  ? `Earthwork: ${formatSwcEarthwork(deleteTarget.earthworkCum)} m³`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        warningMessage="This Soil & Water Conservation (SWC) work record and its attached geo-tagged photos will be permanently deleted and cannot be recovered."
        confirmButtonLabel="Delete Record"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const targetId = deleteTarget.id;
          await onDelete(targetId);
          setDeleteTarget(null);
          if (editId === targetId) {
            resetForm(true);
          }
        }}
      />
    </div>
  );
}
