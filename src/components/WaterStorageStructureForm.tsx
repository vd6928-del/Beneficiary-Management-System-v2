/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Beneficiary,
  LandRecord,
  VillageType,
  WaterStorageStructureRecord,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { canEditRecordForProfile } from '../lib/roles';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import {
  WHS_MONTH_OPTIONS,
  WHS_OWNERSHIP_OPTIONS,
  WHS_STRUCTURE_TYPE_OPTIONS,
  WHS_TYPE_OF_WORK_OPTIONS,
  WHS_WORK_STATUS_OPTIONS,
  WHS_YEAR_OPTIONS,
  computeWhsStorageMetrics,
  computeWhsTotalContribution,
  formatWhsCurrency,
  formatWhsHaM,
  formatWhsLiters,
  formatWhsMcm,
  formatWhsTcm,
  formatWhsVolumeM3,
  isWhsIndividualOwnership,
  isWhsOtherOwnership,
  parseWhsNonNegativeNumber,
  validateWhsWorkDates,
} from '../lib/waterStorageRules';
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
  Filter,
  Image as ImageIcon,
  IndianRupee,
  MapPin,
  RotateCcw,
  Ruler,
  Save,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Waves,
  X,
} from 'lucide-react';

interface WaterStorageStructureFormProps {
  waterStorageStructures: WaterStorageStructureRecord[];
  beneficiaries: Beneficiary[];
  landRecords: LandRecord[];
  onAdd: (record: WaterStorageStructureRecord) => void | Promise<void>;
  onUpdate: (record: WaterStorageStructureRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: WaterStorageStructureRecord | null;
  onClearExternalEdit?: () => void;
}

type PhotoSlotKey = 'before' | 'during' | 'after';

function generateDeleteMathCaptcha(): { expression: string; answer: number } {
  const ops = ['+', '-', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)];
  if (op === '+') {
    const a = Math.floor(Math.random() * 14) + 4;
    const b = Math.floor(Math.random() * 14) + 3;
    return { expression: `${a} + ${b}`, answer: a + b };
  }
  if (op === '-') {
    const a = Math.floor(Math.random() * 15) + 10;
    const b = Math.floor(Math.random() * (a - 3)) + 2;
    return { expression: `${a} - ${b}`, answer: a - b };
  }
  const a = Math.floor(Math.random() * 8) + 2;
  const b = Math.floor(Math.random() * 8) + 2;
  return { expression: `${a} × ${b}`, answer: a * b };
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
  return (WHS_YEAR_OPTIONS as readonly string[]).includes(candidate) ? candidate : '2025-26';
}

function getDefaultMonthName(): string {
  const idx = new Date().getMonth();
  return WHS_MONTH_OPTIONS[idx] || 'January';
}

function getBeneficiaryAadhaar(b: Beneficiary): string {
  return String((b as any).aadhaarNo || (b as any).aadhaarNumber || '').trim();
}

function getBeneficiaryMobile(b: Beneficiary): string {
  return String(b.mobileNo || (b as any).mobileNumber || '').trim();
}

export default function WaterStorageStructureForm({
  waterStorageStructures,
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
}: WaterStorageStructureFormProps) {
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

  // Structure, Schedule & Location fields
  const [structureType, setStructureType] = useState<string>('Farm Pond');
  const [workYear, setWorkYear] = useState<string>(() => getDefaultFinancialYear());
  const [workMonth, setWorkMonth] = useState<string>(() => getDefaultMonthName());
  const [workStartingDate, setWorkStartingDate] = useState('');
  const [workEndDate, setWorkEndDate] = useState('');
  const [workStatus, setWorkStatus] = useState<string>('Planned');
  const [typeOfWork, setTypeOfWork] = useState<string>('New');
  const [gpsCoordinates, setGpsCoordinates] = useState('');
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  // Cost & Beneficiary Contribution
  const [estimatedCost, setEstimatedCost] = useState('');
  const [totalActualExpenses, setTotalActualExpenses] = useState('');
  const [cashContribution, setCashContribution] = useState('');
  const [kindShramdanContribution, setKindShramdanContribution] = useState('');

  // Dimensions
  const [avgWidthM, setAvgWidthM] = useState('');
  const [avgHeightDepthM, setAvgHeightDepthM] = useState('');
  const [avgLengthOrBackwaterM, setAvgLengthOrBackwaterM] = useState('');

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
  const [tableSearch, setTableSearch] = useState('');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState('ALL');
  const [structureFilter, setStructureFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [viewRecord, setViewRecord] = useState<WaterStorageStructureRecord | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    title: string;
    attachment: TempFormAttachmentPayload;
    gps?: string;
    capturedAt?: string;
  } | null>(null);

  // Arithmetic CAPTCHA delete guard
  const [deleteTarget, setDeleteTarget] = useState<WaterStorageStructureRecord | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{ expression: string; answer: number }>(() =>
    generateDeleteMathCaptcha()
  );
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState('');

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

  const isIndividual = isWhsIndividualOwnership(ownership);
  const isOtherOwnership = isWhsOtherOwnership(ownership);

  const totalContribution = useMemo(
    () => computeWhsTotalContribution(cashContribution, kindShramdanContribution),
    [cashContribution, kindShramdanContribution]
  );

  const storageMetrics = useMemo(
    () => computeWhsStorageMetrics(avgWidthM, avgHeightDepthM, avgLengthOrBackwaterM),
    [avgWidthM, avgHeightDepthM, avgLengthOrBackwaterM]
  );

  const dateValidationError = useMemo(
    () => validateWhsWorkDates(workStartingDate, workEndDate),
    [workStartingDate, workEndDate]
  );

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

  // Land records matched to selected beneficiary / family / village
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
        totalAreaHa: parseWhsNonNegativeNumber(lr.totalLandHoldingHa),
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
      const area = parseWhsNonNegativeNumber(lr.totalLandHoldingHa);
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
    // Fallback: include all areas from matchedLandRecords if selected khasra had no matching row
    if (out.length === 0) {
      for (const lr of matchedLandRecords) {
        const area = parseWhsNonNegativeNumber(lr.totalLandHoldingHa);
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

    // Auto-select first matching Khasra & Total Area from Land Records if present
    const uidLower = (b.uniqueId || '').trim().toLowerCase();
    const matchedParcel = landRecords.find(
      (lr) => (lr.uniqueId || '').trim().toLowerCase() === uidLower && (lr.khasraNumber || '').trim()
    );
    if (matchedParcel) {
      setKhasraNumber(matchedParcel.khasraNumber.trim());
      setKhasraCustomMode(false);
      if (parseWhsNonNegativeNumber(matchedParcel.totalLandHoldingHa) > 0) {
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
    setStructureType('Farm Pond');
    setWorkYear(getDefaultFinancialYear());
    setWorkMonth(getDefaultMonthName());
    setWorkStartingDate('');
    setWorkEndDate('');
    setWorkStatus('Planned');
    setTypeOfWork('New');
    setGpsCoordinates('');
    setGpsNotice(null);
    setEstimatedCost('');
    setTotalActualExpenses('');
    setCashContribution('');
    setKindShramdanContribution('');
    setAvgWidthM('');
    setAvgHeightDepthM('');
    setAvgLengthOrBackwaterM('');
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

  const populateForEdit = (rec: WaterStorageStructureRecord) => {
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
    setStructureType(rec.structureType || 'Farm Pond');
    setWorkYear(rec.workYear || getDefaultFinancialYear());
    setWorkMonth(rec.workMonth || getDefaultMonthName());
    setWorkStartingDate(rec.workStartingDate || '');
    setWorkEndDate(rec.workEndDate || '');
    setWorkStatus(rec.workStatus || 'Planned');
    setTypeOfWork(rec.typeOfWork || 'New');
    setGpsCoordinates(rec.gpsCoordinates || '');
    setEstimatedCost(rec.estimatedCost ? String(rec.estimatedCost) : '');
    setTotalActualExpenses(rec.totalActualExpenses ? String(rec.totalActualExpenses) : '');
    setCashContribution(rec.cashContribution ? String(rec.cashContribution) : '');
    setKindShramdanContribution(
      rec.kindShramdanContribution ? String(rec.kindShramdanContribution) : ''
    );
    setAvgWidthM(rec.avgWidthM ? String(rec.avgWidthM) : '');
    setAvgHeightDepthM(rec.avgHeightDepthM ? String(rec.avgHeightDepthM) : '');
    setAvgLengthOrBackwaterM(
      rec.avgLengthOrBackwaterM ? String(rec.avgLengthOrBackwaterM) : ''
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
      setFormError(`Please select all required Geographic Hierarchy fields: ${missingGeo.join(', ')}.`);
      return;
    }

    if (isOtherOwnership && !ownershipOtherName.trim()) {
      setFormError('Please specify the name for "Other" Ownership.');
      return;
    }

    // Individual-only mandatory checks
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

    if (dateValidationError) {
      setFormError(dateValidationError);
      return;
    }

    const record: WaterStorageStructureRecord = {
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
      totalAreaHa: parseWhsNonNegativeNumber(totalAreaHa),
      structureType: structureType.trim() || 'Farm Pond',
      workYear: workYear.trim(),
      workMonth: workMonth.trim(),
      workStartingDate: workStartingDate.trim(),
      workEndDate: workEndDate.trim(),
      workStatus: workStatus.trim() || 'Planned',
      typeOfWork: typeOfWork.trim() || 'New',
      gpsCoordinates: gpsCoordinates.trim(),
      estimatedCost: parseWhsNonNegativeNumber(estimatedCost),
      totalActualExpenses: parseWhsNonNegativeNumber(totalActualExpenses),
      cashContribution: parseWhsNonNegativeNumber(cashContribution),
      kindShramdanContribution: parseWhsNonNegativeNumber(kindShramdanContribution),
      totalContribution,
      avgWidthM: parseWhsNonNegativeNumber(avgWidthM),
      avgHeightDepthM: parseWhsNonNegativeNumber(avgHeightDepthM),
      avgLengthOrBackwaterM: parseWhsNonNegativeNumber(avgLengthOrBackwaterM),
      // Store raw numeric values (0 if any dimension is 0/blank — never NaN)
      volumeM3: storageMetrics.volumeM3,
      storageCapacityTcm: storageMetrics.storageCapacityTcm,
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
        ? waterStorageStructures.find((r) => r.id === editId)?.createdAt ||
          new Date().toISOString()
        : new Date().toISOString(),
    };

    setSaving(true);
    try {
      if (editId) {
        await onUpdate(record);
        setFormSuccess('Water Storage Structure (WHS) record updated successfully.');
      } else {
        await onAdd(record);
        setFormSuccess('Water Storage Structure (WHS) record saved successfully.');
      }
      resetForm(true);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Water Storage Structure record.');
    } finally {
      setSaving(false);
    }
  };

  // Filtered table records & KPI totals
  const villageOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of waterStorageStructures) {
      if (r.village) s.add(r.village);
    }
    return Array.from(s).sort();
  }, [waterStorageStructures]);

  const filteredRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return waterStorageStructures.filter((r) => {
      if (villageFilter !== 'ALL' && r.village !== villageFilter) return false;
      if (ownershipFilter !== 'ALL' && r.ownership !== ownershipFilter) return false;
      if (structureFilter !== 'ALL' && r.structureType !== structureFilter) return false;
      if (statusFilter !== 'ALL' && r.workStatus !== statusFilter) return false;
      if (!q) return true;
      return [
        r.beneficiaryName,
        r.familyUniqueId,
        r.memberUniqueId,
        r.khasraNumber,
        r.structureType,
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
  }, [waterStorageStructures, tableSearch, villageFilter, ownershipFilter, structureFilter, statusFilter]);

  const tableTotals = useMemo(() => {
    let totalVolumeM3 = 0;
    let totalActual = 0;
    let totalEstimated = 0;
    let totalContrib = 0;
    let completedCount = 0;
    for (const r of filteredRecords) {
      const vol = parseWhsNonNegativeNumber(r.volumeM3);
      totalVolumeM3 += vol;
      totalActual += parseWhsNonNegativeNumber(r.totalActualExpenses);
      totalEstimated += parseWhsNonNegativeNumber(r.estimatedCost);
      totalContrib += parseWhsNonNegativeNumber(r.totalContribution);
      if (String(r.workStatus || '').toLowerCase() === 'completed') completedCount += 1;
    }
    return {
      count: filteredRecords.length,
      completedCount,
      totalVolumeM3,
      totalTcm: totalVolumeM3 / 1000,
      totalActual,
      totalEstimated,
      totalContrib,
    };
  }, [filteredRecords]);

  const openDeleteCaptcha = (rec: WaterStorageStructureRecord) => {
    setDeleteTarget(rec);
    setDeleteCaptcha(generateDeleteMathCaptcha());
    setDeleteCaptchaInput('');
    setDeleteCaptchaError('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const parsed = Number(deleteCaptchaInput.trim());
    if (!deleteCaptchaInput.trim() || !Number.isFinite(parsed) || parsed !== deleteCaptcha.answer) {
      setDeleteCaptchaError(`Incorrect answer. Please solve ${deleteCaptcha.expression}.`);
      return;
    }
    await onDelete(deleteTarget.id);
    setDeleteTarget(null);
    setDeleteCaptchaInput('');
    setDeleteCaptchaError('');
  };

  const handleExport = () => {
    onExportCSV(
      filteredRecords.map((r) => {
        const vol = parseWhsNonNegativeNumber(r.volumeM3);
        const tcm = vol / 1000;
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
          'Total Area (ha)': parseWhsNonNegativeNumber(r.totalAreaHa),
          'Structure Type': r.structureType || '',
          'Year of Work': r.workYear || '',
          'Month of Work': r.workMonth || '',
          'Work Starting Date': r.workStartingDate || '',
          'Work End Date': r.workEndDate || '',
          'Work Status': r.workStatus || '',
          'Type of Work': r.typeOfWork || '',
          'Work Site Lat / Long': r.gpsCoordinates || '',
          'Estimated Cost (INR)': parseWhsNonNegativeNumber(r.estimatedCost),
          'Total Actual Expenses (INR)': parseWhsNonNegativeNumber(r.totalActualExpenses),
          'Cash Contribution (INR)': parseWhsNonNegativeNumber(r.cashContribution),
          'Kind / Shramdan Contribution (INR)': parseWhsNonNegativeNumber(r.kindShramdanContribution),
          'Total Contribution (INR)': parseWhsNonNegativeNumber(r.totalContribution),
          'Avg Width (m)': parseWhsNonNegativeNumber(r.avgWidthM),
          'Avg Height / Depth (m)': parseWhsNonNegativeNumber(r.avgHeightDepthM),
          'Avg Length / Backwater Length (m)': parseWhsNonNegativeNumber(r.avgLengthOrBackwaterM),
          'Volume (m3)': Number(vol.toFixed(2)),
          'Storage Capacity (TCM)': Number(tcm.toFixed(3)),
          'Storage Capacity (Liters)': Math.round(vol * 1000),
          'Storage Capacity (ha-m)': Number((vol / 10000).toFixed(4)),
          'Storage Capacity (MCM)': Number((vol / 1000000).toFixed(6)),
          'Before Work Photo': r.beforeWorkPhoto ? `Attached${r.beforeWorkPhotoGps ? ` (${r.beforeWorkPhotoGps})` : ''}` : 'Not Uploaded',
          'During Work Photo': r.duringWorkPhoto ? `Attached${r.duringWorkPhotoGps ? ` (${r.duringWorkPhotoGps})` : ''}` : 'Not Uploaded',
          'After Work Photo': r.afterWorkPhoto ? `Attached${r.afterWorkPhotoGps ? ` (${r.afterWorkPhotoGps})` : ''}` : 'Not Uploaded',
          Remarks: r.remarks || '',
          'Entry Date': r.entryDate || '',
        };
      }),
      'Water_Storage_Structure_WHS_Details'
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
                <Waves className="w-5 h-5 text-sky-300" />
                <h3 className="text-base font-bold tracking-tight">
                  Water Storage Structure (WHS) Details
                </h3>
              </div>
              <p className="text-xs text-sky-100/90 mt-0.5">
                Watershed Development — Farm Pond, Check Dam, Stop Dam, ECD &amp; Percolation Tank Tracking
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

            {/* 1. Organization, Projects & Geographic Hierarchy */}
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
                    fieldKey="whs_ownership"
                    label="Ownership"
                    value={ownership}
                    onChange={(next) => setOwnership(next)}
                    defaultOptions={[...WHS_OWNERSHIP_OPTIONS]}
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
                      placeholder="Enter SHG / Trust / Cooperative / Committee name"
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

            {/* 3. Structure Details, Schedule & Site GPS */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <Waves className="w-3.5 h-3.5 text-sky-700" />
                <span>3. Structure Classification, Work Schedule &amp; GPS Location</span>
              </h5>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <ManagedDropdown
                  fieldKey="whs_structure_type"
                  label="Structure Type"
                  value={structureType}
                  onChange={setStructureType}
                  defaultOptions={[...WHS_STRUCTURE_TYPE_OPTIONS]}
                  required
                />
                <ManagedDropdown
                  fieldKey="whs_work_year"
                  label="Year of Work"
                  value={workYear}
                  onChange={setWorkYear}
                  defaultOptions={[...WHS_YEAR_OPTIONS]}
                />
                <ManagedDropdown
                  fieldKey="whs_work_month"
                  label="Month of Work"
                  value={workMonth}
                  onChange={setWorkMonth}
                  defaultOptions={[...WHS_MONTH_OPTIONS]}
                />
                <ManagedDropdown
                  fieldKey="whs_work_status"
                  label="Work Status"
                  value={workStatus}
                  onChange={setWorkStatus}
                  defaultOptions={[...WHS_WORK_STATUS_OPTIONS]}
                  required
                />
                <ManagedDropdown
                  fieldKey="whs_type_of_work"
                  label="Type of Work"
                  value={typeOfWork}
                  onChange={setTypeOfWork}
                  defaultOptions={[...WHS_TYPE_OF_WORK_OPTIONS]}
                  required
                />
                <div>
                  <label className={labelCls}>Work Starting Date</label>
                  <input
                    type="date"
                    value={workStartingDate}
                    onChange={(e) => setWorkStartingDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Work End Date</label>
                  <input
                    type="date"
                    min={workStartingDate || undefined}
                    value={workEndDate}
                    onChange={(e) => setWorkEndDate(e.target.value)}
                    className={`${inputCls} ${dateValidationError ? 'border-rose-400 focus:ring-rose-500' : ''}`}
                  />
                  {dateValidationError && (
                    <p className="text-[11px] font-medium text-rose-700 mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{dateValidationError}</span>
                    </p>
                  )}
                </div>
                <div>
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
                      className="px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 shrink-0 transition"
                    >
                      <Compass className="w-4 h-4" />
                    </button>
                  </div>
                  {gpsNotice && <p className="text-[11px] text-amber-700 mt-1">{gpsNotice}</p>}
                </div>
              </div>
            </div>

            {/* 4. Cost & Beneficiary Contribution */}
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
                    ₹ {formatWhsCurrency(totalContribution)}
                  </div>
                </div>
              </div>
            </div>

            {/* 5. Dimensions & Storage Capacity */}
            <div className="space-y-4">
              <h5 className={sectionHeaderCls}>
                <Ruler className="w-3.5 h-3.5 text-indigo-700" />
                <span>5. Dimensions &amp; Storage Capacity</span>
              </h5>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Average Width of Structure (meter)</label>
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
                  <label className={labelCls}>Average Height / Depth of Structure (meter)</label>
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
                  <label className={labelCls}>Average Length / Backwater Length (meter)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={avgLengthOrBackwaterM}
                    onChange={(e) => setAvgLengthOrBackwaterM(e.target.value)}
                    placeholder="0.00"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
                    Volume (m³)
                  </div>
                  <div className="text-lg font-extrabold text-sky-950 font-mono mt-0.5">
                    {formatWhsVolumeM3(storageMetrics.volumeM3)}
                  </div>
                  <div className="text-[10px] text-sky-700">W × H/D × L (2 dec)</div>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                    Storage Capacity (TCM)
                  </div>
                  <div className="text-lg font-extrabold text-indigo-950 font-mono mt-0.5">
                    {formatWhsTcm(storageMetrics.storageCapacityTcm)}
                  </div>
                  <div className="text-[10px] text-indigo-700">Volume ÷ 1000 (3 dec)</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Liters (Read-Only)
                  </div>
                  <div className="text-sm font-bold text-slate-800 font-mono mt-1">
                    {formatWhsLiters(storageMetrics.volumeM3)} L
                  </div>
                  <div className="text-[10px] text-slate-400">m³ × 1,000</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    ha-m (Read-Only)
                  </div>
                  <div className="text-sm font-bold text-slate-800 font-mono mt-1">
                    {formatWhsHaM(storageMetrics.volumeM3)} ha-m
                  </div>
                  <div className="text-[10px] text-slate-400">m³ ÷ 10,000</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    MCM (Read-Only)
                  </div>
                  <div className="text-sm font-bold text-slate-800 font-mono mt-1">
                    {formatWhsMcm(storageMetrics.volumeM3)} MCM
                  </div>
                  <div className="text-[10px] text-slate-400">m³ ÷ 1,000,000</div>
                </div>
              </div>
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
                  'Completed structure photo (geo-tagged)',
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
                  placeholder="Any field observation, catchment details, or maintenance notes..."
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
                  {saving ? 'Saving...' : editId ? 'Update WHS Record' : 'Save WHS Record'}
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
                  Saved Water Storage Structures ({tableTotals.count})
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Completed: {tableTotals.completedCount} · Total Volume:{' '}
                  {formatWhsVolumeM3(tableTotals.totalVolumeM3)} m³ ({formatWhsTcm(tableTotals.totalTcm)} TCM) ·{' '}
                  {formatWhsLiters(tableTotals.totalVolumeM3)} L · {formatWhsHaM(tableTotals.totalVolumeM3)} ha-m ·{' '}
                  {formatWhsMcm(tableTotals.totalVolumeM3)} MCM
                </p>
                <p className="text-[11px] text-slate-500">
                  Estimated: ₹{formatWhsCurrency(tableTotals.totalEstimated)} · Actual Expenses: ₹
                  {formatWhsCurrency(tableTotals.totalActual)} · Total Contribution: ₹
                  {formatWhsCurrency(tableTotals.totalContrib)}
                </p>
              </div>

              <button
                type="button"
                onClick={handleExport}
                disabled={filteredRecords.length === 0}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start lg:self-auto transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Search beneficiary, ID, khasra, structure..."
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
                {WHS_OWNERSHIP_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              <select
                value={structureFilter}
                onChange={(e) => setStructureFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="ALL">All Structures</option>
                {WHS_STRUCTURE_TYPE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none"
              >
                <option value="ALL">All Statuses</option>
                {WHS_WORK_STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#C6D9FC] text-slate-900 border-b border-slate-300">
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Structure &amp; Ownership</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Beneficiary / IDs</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Location &amp; Khasra</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Schedule &amp; Status</th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">Cost / Contrib (₹)</th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">Volume (m³) / TCM</th>
                  <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Before / After Photos</th>
                  <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400 text-xs">
                      No Water Storage Structure (WHS) records found.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((rec) => {
                    const beforeAtt = parseTempFormAttachment(rec.beforeWorkPhoto);
                    const afterAtt = parseTempFormAttachment(rec.afterWorkPhoto);
                    const canEditRow = canEditRecordForProfile(
                      profile,
                      rec,
                      'waterStorageStructure'
                    );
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
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="font-bold text-slate-900">{rec.structureType}</div>
                          <div className="text-[11px] text-slate-600">
                            {rec.ownership}
                            {rec.ownershipOtherName ? ` — ${rec.ownershipOtherName}` : ''}
                          </div>
                          <div className="text-[10px] text-slate-400">{rec.typeOfWork}</div>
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
                            Act: ₹{formatWhsCurrency(rec.totalActualExpenses)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Est: ₹{formatWhsCurrency(rec.estimatedCost)}
                          </div>
                          <div className="text-[10px] text-emerald-700 font-semibold">
                            Contrib: ₹{formatWhsCurrency(rec.totalContribution)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono">
                          <div className="text-sky-900 font-bold">
                            {formatWhsVolumeM3(rec.volumeM3)} m³
                          </div>
                          <div className="text-[11px] text-indigo-700 font-semibold">
                            {formatWhsTcm(rec.storageCapacityTcm)} TCM
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {formatWhsLiters(rec.volumeM3)} L
                          </div>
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
                                  onClick={() => openDeleteCaptcha(rec)}
                                  title="Delete record (CAPTCHA protected)"
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* Record Detail Modal */}
      <RecordDetailModal
        isOpen={Boolean(viewRecord)}
        title="Water Storage Structure (WHS) Details"
        subtitle={
          viewRecord
            ? `${viewRecord.structureType} · ${viewRecord.village} · ${formatWhsVolumeM3(viewRecord.volumeM3)} m³ (${formatWhsTcm(viewRecord.storageCapacityTcm)} TCM)`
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
          viewRecord &&
            canEditRecordForProfile(profile, viewRecord, 'waterStorageStructure')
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
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <CaptchaLockIndicator size="sm" />
                <div>
                  <h5 className="text-sm font-bold text-slate-900">Confirm Delete (CAPTCHA)</h5>
                  <p className="text-[11px] text-slate-500">
                    {deleteTarget.structureType} — {deleteTarget.village}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
              <div className="text-[11px] text-amber-800 font-medium">
                Solve this arithmetic CAPTCHA to delete permanently:
              </div>
              <div className="text-xl font-extrabold text-amber-950 font-mono mt-1">
                {deleteCaptcha.expression} = ?
              </div>
            </div>

            <div>
              <input
                type="number"
                value={deleteCaptchaInput}
                onChange={(e) => {
                  setDeleteCaptchaInput(e.target.value);
                  setDeleteCaptchaError('');
                }}
                placeholder="Enter answer"
                className={inputCls}
                autoFocus
              />
              {deleteCaptchaError && (
                <p className="text-[11px] text-rose-700 mt-1 font-medium">
                  {deleteCaptchaError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
