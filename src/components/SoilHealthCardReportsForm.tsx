/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Beneficiary,
  CostAllocationSelection,
  CostCategoryRecord,
  CostCentreRecord,
  Form1CRAActivity,
  LandRecord,
  SoilHealthCardFormData,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { sameGeo } from '../lib/geoHierarchy';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import CostAllocationFields, { EMPTY_COST_ALLOCATION } from './CostAllocationFields';
import {
  deriveYearMonthFromDate,
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
  YEAR_OPTIONS,
} from './FormFieldControls';
import {
  CRA_THEME_LABEL,
  SHC_EC_OPTIONS,
  SHC_MICRONUTRIENTS_OPTIONS,
  SHC_NPK_LEVEL_OPTIONS,
  SHC_ORGANIC_CARBON_OPTIONS,
  SHC_RECOMMENDED_AMENDMENTS_OPTIONS,
  SHC_SAMPLING_DEPTH_SUGGESTIONS,
  SHC_SOIL_PH_OPTIONS,
  SHC_STATUS_REQUIRING_REPORT_DATE,
  SHC_SULPHUR_OPTIONS,
  SHC_TESTING_LAB_OPTIONS,
  SHC_TESTING_STATUS_OPTIONS,
  SOIL_HEALTH_CARD_FORM_KEY,
  SOIL_HEALTH_CARD_FORM_LABEL,
} from '../data/dynamicFormConsole';
import {
  downloadTempFormAttachment,
  formatFileSize,
  parseTempFormAttachment,
  readAndOptimizePhotoFile,
  readDocumentAttachmentFile,
  serializeTempFormAttachment,
  TempFormAttachmentPayload,
} from '../utils/tempFormAttachments';
import MultiSelectDropdown from './MultiSelectDropdown';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  FlaskConical,
  Info,
  Layers,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';

interface SoilHealthCardReportsFormProps {
  activities: Form1CRAActivity[];
  beneficiaries: Beneficiary[];
  landRecords: LandRecord[];
  onAdd: (act: Form1CRAActivity) => void | Promise<void>;
  onUpdate: (act: Form1CRAActivity) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form1CRAActivity | null;
  onClearExternalEdit?: () => void;
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
}

interface KhasraChoiceItem {
  key: string;
  landRecordId: string;
  khasra: string;
  totalLandHoldingHa: number;
  soilTypes: string[];
  landType: string;
  ownershipType: string;
}

const ALLOWED_SHC_DOC_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const ALLOWED_SHC_DOC_EXT_RE = /\.(pdf|jpg|jpeg|png)$/i;

function getLocalTodayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDefaultCurrentYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const fyStart = now.getMonth() >= 3 ? y : y - 1;
  const candidate = `${fyStart}-${String(fyStart + 1).slice(-2)}`;
  return YEAR_OPTIONS.includes(candidate) ? candidate : YEAR_OPTIONS[0];
}

export function isSoilHealthCardActivity(act: Form1CRAActivity): boolean {
  const fd = act.formData as Partial<SoilHealthCardFormData> | undefined;
  return (
    fd?.relatedFormKey === SOIL_HEALTH_CARD_FORM_KEY ||
    act.activityName === SOIL_HEALTH_CARD_FORM_LABEL
  );
}

function splitKhasraTokens(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw).split(/[,;\n]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(clean);
  }
  return out;
}

function buildKhasraChoices(records: LandRecord[]): KhasraChoiceItem[] {
  const choices: KhasraChoiceItem[] = [];
  records.forEach((lr) => {
    const tokens = splitKhasraTokens(lr.khasraNumber);
    tokens.forEach((khasra) => {
      choices.push({
        key: `${lr.id}::${khasra}`,
        landRecordId: lr.id,
        khasra,
        totalLandHoldingHa: Number(lr.totalLandHoldingHa) || 0,
        soilTypes: Array.isArray(lr.soilTypes) ? lr.soilTypes.filter(Boolean) : [],
        landType: lr.landType || '',
        ownershipType: lr.ownershipType || '',
      });
    });
  });
  return choices;
}

function getTestingStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Soil Health Card Issued':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Report Received':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'Sent to Lab':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Sample Collected':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export default function SoilHealthCardReportsForm({
  activities,
  beneficiaries,
  landRecords,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
  costCategories = [],
  costCentres = [],
}: SoilHealthCardReportsFormProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);
  const todayYmd = getLocalTodayYmd();

  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Farmer / Beneficiary auto-fetch fields
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [uniqueId, setUniqueId] = useState('');
  const [farmerName, setFarmerName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [beneficiaryHasAadhaar, setBeneficiaryHasAadhaar] = useState(false);
  const [beneficiaryHasMobile, setBeneficiaryHasMobile] = useState(false);

  // Land Record & Multi-Khasra auto-fetch fields
  const [selectedLandRecordIds, setSelectedLandRecordIds] = useState<string[]>([]);
  const [selectedKhasraKeys, setSelectedKhasraKeys] = useState<string[]>([]);
  const [khasraPickerOpen, setKhasraPickerOpen] = useState(false);
  const khasraPickerRef = useRef<HTMLDivElement | null>(null);
  const [khasraNumber, setKhasraNumber] = useState('');
  const [totalRakbaHa, setTotalRakbaHa] = useState('');
  const [soilTypes, setSoilTypes] = useState<string[]>([]);
  const [soilTypeManual, setSoilTypeManual] = useState('');
  const [hasAutoRakba, setHasAutoRakba] = useState(false);
  const [hasAutoSoil, setHasAutoSoil] = useState(false);

  // Sample & Lab Details
  const [sampleIdShcNo, setSampleIdShcNo] = useState('');
  const [sampleCollectionDate, setSampleCollectionDate] = useState('');
  const [samplingDepth, setSamplingDepth] = useState('');
  const [testingLabSource, setTestingLabSource] = useState('');
  const [testingLabSourceOther, setTestingLabSourceOther] = useState('');
  const [testingStatus, setTestingStatus] = useState<string>('Sample Collected');
  const [reportShcDate, setReportShcDate] = useState('');

  // Soil Health Parameters
  const [soilPh, setSoilPh] = useState('');
  const [electricalConductivity, setElectricalConductivity] = useState('');
  const [organicCarbon, setOrganicCarbon] = useState('');
  const [availableNitrogen, setAvailableNitrogen] = useState('');
  const [availablePhosphorus, setAvailablePhosphorus] = useState('');
  const [availablePotassium, setAvailablePotassium] = useState('');
  const [sulphur, setSulphur] = useState('');
  const [micronutrients, setMicronutrients] = useState('');
  const [recommendedAmendments, setRecommendedAmendments] = useState<string[]>([]);

  // Attachment & Remarks
  const [shcAttachment, setShcAttachment] = useState<TempFormAttachmentPayload | null>(null);
  const [attachmentUploading, setAttachmentUploading] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);
  const [remarks, setRemarks] = useState('');

  // Register filters & Modals
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [viewingRecord, setViewingRecord] = useState<Form1CRAActivity | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<TempFormAttachmentPayload | null>(null);

  // Year is auto-derived from Sample Collection Date
  const derivedYear = useMemo(
    () => deriveYearMonthFromDate(sampleCollectionDate).fyYear,
    [sampleCollectionDate]
  );

  // Close Khasra dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (khasraPickerRef.current && !khasraPickerRef.current.contains(e.target as Node)) {
        setKhasraPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Sync default workspace Organization & Project selection when not editing
  useEffect(() => {
    if (!editingId) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingId, resolveGeoSelection]);

  // Beneficiaries scoped to selected Organization, Project & Geographic Hierarchy
  const scopedBeneficiariesForDropdown = useMemo(() => {
    return (beneficiaries || []).filter((b) => {
      if (geo.organizationId && b.organizationId && b.organizationId !== geo.organizationId) {
        return false;
      }
      if (geo.projectId && b.projectId && b.projectId !== geo.projectId) {
        return false;
      }
      if (geo.stateName && b.stateName && !sameGeo(b.stateName, geo.stateName)) {
        return false;
      }
      if (geo.districtName && b.districtName && !sameGeo(b.districtName, geo.districtName)) {
        return false;
      }
      if (geo.tehsilName && b.tehsilName && !sameGeo(b.tehsilName, geo.tehsilName)) {
        return false;
      }
      if (geo.blockName && b.blockName && !sameGeo(b.blockName, geo.blockName)) {
        return false;
      }
      const bCluster = b.clusterName || b.cluster;
      if (geo.clusterName && bCluster && !sameGeo(bCluster, geo.clusterName)) {
        return false;
      }
      if (geo.gramPanchayat && b.gramPanchayat && !sameGeo(b.gramPanchayat, geo.gramPanchayat)) {
        return false;
      }
      if (geo.villageName && !sameGeo(b.village || b.villageName, geo.villageName)) {
        return false;
      }
      return true;
    });
  }, [beneficiaries, geo]);

  // Fast beneficiary & land-record lookup maps
  const beneficiaryByUniqueId = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    (beneficiaries || []).forEach((b) => {
      const k = (b.uniqueId || '').trim().toLowerCase();
      if (k) map.set(k, b);
    });
    return map;
  }, [beneficiaries]);

  const beneficiaryById = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    (beneficiaries || []).forEach((b) => {
      if (b.id) map.set(b.id, b);
    });
    return map;
  }, [beneficiaries]);

  const findLandRecordsForFarmer = (b: Beneficiary | null, uidRaw?: string): LandRecord[] => {
    const targetUid = (b?.uniqueId || uidRaw || '').trim().toLowerCase();
    const targetName = (b?.name || '').trim().toLowerCase();
    const targetVillage = b?.village || b?.villageName || '';

    return (landRecords || []).filter((lr) => {
      const lrUid = (lr.uniqueId || '').trim().toLowerCase();
      if (targetUid && lrUid && lrUid === targetUid) return true;
      if (
        targetName &&
        !lrUid &&
        (lr.farmerName || '').trim().toLowerCase() === targetName &&
        (!targetVillage || sameGeo(lr.village || lr.villageName, targetVillage))
      ) {
        return true;
      }
      return false;
    });
  };

  const linkedBeneficiary = useMemo(() => {
    if (selectedBeneficiaryId && beneficiaryById.has(selectedBeneficiaryId)) {
      return beneficiaryById.get(selectedBeneficiaryId) || null;
    }
    const uidKey = uniqueId.trim().toLowerCase();
    if (uidKey && beneficiaryByUniqueId.has(uidKey)) {
      return beneficiaryByUniqueId.get(uidKey) || null;
    }
    return null;
  }, [selectedBeneficiaryId, uniqueId, beneficiaryById, beneficiaryByUniqueId]);

  const matchedLandRecords = useMemo(
    () => findLandRecordsForFarmer(linkedBeneficiary, uniqueId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linkedBeneficiary, uniqueId, landRecords]
  );

  const khasraChoices = useMemo(
    () => buildKhasraChoices(matchedLandRecords),
    [matchedLandRecords]
  );

  const applySelectedKhasraKeys = (
    keys: string[],
    choices: KhasraChoiceItem[],
    farmerLands: LandRecord[]
  ) => {
    setSelectedKhasraKeys(keys);
    if (keys.length === 0) {
      setSelectedLandRecordIds([]);
      setKhasraNumber('');
      setTotalRakbaHa('');
      setSoilTypes([]);
      setSoilTypeManual('');
      setHasAutoRakba(false);
      setHasAutoSoil(false);
      return;
    }

    const chosenItems = choices.filter((c) => keys.includes(c.key));
    const distinctLrIds = Array.from(new Set(chosenItems.map((c) => c.landRecordId)));
    const selectedLandRecs = farmerLands.filter((lr) => distinctLrIds.includes(lr.id));

    setSelectedLandRecordIds(distinctLrIds);
    setKhasraNumber(chosenItems.map((c) => c.khasra).join(', '));

    const rakbaSum = selectedLandRecs.reduce(
      (sum, lr) => sum + (Number(lr.totalLandHoldingHa) || 0),
      0
    );
    if (rakbaSum > 0) {
      setTotalRakbaHa(String(Number(rakbaSum.toFixed(4))));
      setHasAutoRakba(true);
    } else {
      setTotalRakbaHa('');
      setHasAutoRakba(false);
    }

    const mergedSoils = Array.from(
      new Set(
        selectedLandRecs.flatMap((lr) =>
          Array.isArray(lr.soilTypes) ? lr.soilTypes.filter(Boolean) : []
        )
      )
    );
    if (mergedSoils.length > 0) {
      setSoilTypes(mergedSoils);
      setSoilTypeManual(mergedSoils.join(', '));
      setHasAutoSoil(true);
    } else {
      setSoilTypes([]);
      setSoilTypeManual('');
      setHasAutoSoil(false);
    }
  };

  const toggleKhasraChoice = (key: string) => {
    const exists = selectedKhasraKeys.includes(key);
    const nextKeys = exists
      ? selectedKhasraKeys.filter((k) => k !== key)
      : [...selectedKhasraKeys, key];
    applySelectedKhasraKeys(nextKeys, khasraChoices, matchedLandRecords);
  };

  const handleSelectBeneficiary = (b: Beneficiary) => {
    const farmerLands = findLandRecordsForFarmer(b);
    const primaryLand = farmerLands[0] || null;
    const farmerKhasras = buildKhasraChoices(farmerLands);

    setSelectedBeneficiaryId(b.id);
    setUniqueId(b.uniqueId || '');
    setFarmerName(b.name || '');
    setFatherHusbandName(b.fatherHusbandName || primaryLand?.fatherHusbandName || '');
    setGender(b.gender || 'Male');

    const benAadhaar = (b.aadhaarNo || '').trim();
    const benMobile = (b.mobileNo || '').trim();
    setAadhaarNo(benAadhaar);
    setMobileNo(benMobile);
    setBeneficiaryHasAadhaar(Boolean(benAadhaar));
    setBeneficiaryHasMobile(Boolean(benMobile));
    setKhasraPickerOpen(false);

    if (farmerKhasras.length === 1) {
      // Exactly 1 Khasra found: auto-select it directly
      applySelectedKhasraKeys([farmerKhasras[0].key], farmerKhasras, farmerLands);
    } else if (farmerKhasras.length > 1) {
      // Multiple Khasra / Survey Numbers found: let user choose explicitly so wrong Khasra isn't attached
      applySelectedKhasraKeys([], farmerKhasras, farmerLands);
    } else if (farmerLands.length === 1 && primaryLand) {
      // Single land record exists without khasra number filled: still auto-fetch Rakba & Soil Type
      setSelectedKhasraKeys([]);
      setSelectedLandRecordIds([primaryLand.id]);
      setKhasraNumber('');
      const rakba = Number(primaryLand.totalLandHoldingHa) || 0;
      if (rakba > 0) {
        setTotalRakbaHa(String(Number(rakba.toFixed(4))));
        setHasAutoRakba(true);
      } else {
        setTotalRakbaHa('');
        setHasAutoRakba(false);
      }
      const soils = Array.isArray(primaryLand.soilTypes)
        ? primaryLand.soilTypes.filter(Boolean)
        : [];
      setSoilTypes(soils);
      setSoilTypeManual(soils.join(', '));
      setHasAutoSoil(soils.length > 0);
    } else {
      setSelectedKhasraKeys([]);
      setSelectedLandRecordIds([]);
      setKhasraNumber('');
      setTotalRakbaHa('');
      setSoilTypes([]);
      setSoilTypeManual('');
      setHasAutoRakba(false);
      setHasAutoSoil(false);
    }
  };

  const clearLinkedBeneficiary = () => {
    setSelectedBeneficiaryId('');
    setUniqueId('');
    setFarmerName('');
    setFatherHusbandName('');
    setGender('Male');
    setAadhaarNo('');
    setMobileNo('');
    setBeneficiaryHasAadhaar(false);
    setBeneficiaryHasMobile(false);
    setSelectedLandRecordIds([]);
    setSelectedKhasraKeys([]);
    setKhasraPickerOpen(false);
    setKhasraNumber('');
    setTotalRakbaHa('');
    setSoilTypes([]);
    setSoilTypeManual('');
    setHasAutoRakba(false);
    setHasAutoSoil(false);
  };

  const resetForm = (keepGeo = false) => {
    setEditingId(null);
    clearLinkedBeneficiary();
    setSampleIdShcNo('');
    setSampleCollectionDate('');
    setSamplingDepth('');
    setTestingLabSource('');
    setTestingLabSourceOther('');
    setTestingStatus('Sample Collected');
    setReportShcDate('');
    setSoilPh('');
    setElectricalConductivity('');
    setOrganicCarbon('');
    setAvailableNitrogen('');
    setAvailablePhosphorus('');
    setAvailablePotassium('');
    setSulphur('');
    setMicronutrients('');
    setRecommendedAmendments([]);
    setShcAttachment(null);
    setAttachmentError(null);
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setRemarks('');
    setFormError(null);
    if (!keepGeo) {
      setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    }
    onClearExternalEdit?.();
  };

  const handleStartEdit = (rec: Form1CRAActivity) => {
    const fd = (rec.formData || {}) as Partial<SoilHealthCardFormData>;
    const matchedBen = beneficiaryByUniqueId.get((rec.uniqueId || '').trim().toLowerCase()) || null;
    const farmerLands = findLandRecordsForFarmer(matchedBen, rec.uniqueId);
    const farmerKhasras = buildKhasraChoices(farmerLands);

    setEditingId(rec.id);
    setFormError(null);
    setSelectedBeneficiaryId(matchedBen?.id || '');
    setUniqueId(rec.uniqueId || '');
    setFarmerName(rec.nameOfFarmer || matchedBen?.name || '');
    setFatherHusbandName(rec.fatherHusbandName || matchedBen?.fatherHusbandName || '');
    setGender(rec.gender || matchedBen?.gender || 'Male');

    const benAadhaar = (matchedBen?.aadhaarNo || '').trim();
    const benMobile = (matchedBen?.mobileNo || '').trim();
    setAadhaarNo(fd.aadhaarNo || benAadhaar);
    setMobileNo(fd.mobileNo || benMobile);
    setBeneficiaryHasAadhaar(Boolean(benAadhaar));
    setBeneficiaryHasMobile(Boolean(benMobile));

    setGeo(
      resolveGeoSelection({
        organizationId: rec.organizationId || matchedBen?.organizationId || '',
        organizationName: rec.organizationName || matchedBen?.organizationName || '',
        projectId: rec.projectId || matchedBen?.projectId || '',
        projectName: rec.projectName || matchedBen?.projectName || '',
        stateName: rec.stateName || matchedBen?.stateName || '',
        districtName: rec.districtName || matchedBen?.districtName || '',
        tehsilName: rec.tehsilName || matchedBen?.tehsilName || '',
        blockName: rec.blockName || matchedBen?.blockName || '',
        clusterName:
          rec.clusterName || rec.cluster || matchedBen?.clusterName || matchedBen?.cluster || '',
        gramPanchayat: rec.gramPanchayat || matchedBen?.gramPanchayat || '',
        villageName:
          rec.villageName || rec.village || matchedBen?.villageName || matchedBen?.village || '',
      })
    );

    const savedKhasraTokens = Array.isArray(fd.selectedKhasras)
      ? fd.selectedKhasras
      : splitKhasraTokens(fd.khasraNumber);
    const savedLrIds = Array.isArray(fd.selectedLandRecordIds)
      ? fd.selectedLandRecordIds
      : fd.landRecordId
        ? [fd.landRecordId]
        : [];
    const matchedKeys = farmerKhasras
      .filter((choice) => {
        const khasraMatch = savedKhasraTokens.some(
          (t) => t.trim().toLowerCase() === choice.khasra.trim().toLowerCase()
        );
        if (!khasraMatch) return false;
        if (savedLrIds.length > 0) return savedLrIds.includes(choice.landRecordId);
        return true;
      })
      .map((c) => c.key);

    setSelectedKhasraKeys(matchedKeys);
    setSelectedLandRecordIds(
      matchedKeys.length > 0
        ? Array.from(
            new Set(
              farmerKhasras
                .filter((c) => matchedKeys.includes(c.key))
                .map((c) => c.landRecordId)
            )
          )
        : savedLrIds
    );
    setKhasraNumber(fd.khasraNumber || '');

    const rakbaNum = Number(fd.totalRakbaHa ?? rec.unit1Value ?? 0);
    setTotalRakbaHa(Number.isFinite(rakbaNum) && rakbaNum > 0 ? String(rakbaNum) : '');
    setHasAutoRakba(matchedKeys.length > 0 && Number.isFinite(rakbaNum) && rakbaNum > 0);

    const soils = Array.isArray(fd.soilTypes) ? fd.soilTypes.filter(Boolean) : [];
    setSoilTypes(soils);
    setSoilTypeManual(soils.join(', '));
    setHasAutoSoil(matchedKeys.length > 0 && soils.length > 0);

    setSampleIdShcNo(fd.sampleIdShcNo || '');
    setSampleCollectionDate(fd.sampleCollectionDate || '');
    setSamplingDepth(fd.samplingDepth || '');
    setTestingLabSource(fd.testingLabSource || '');
    setTestingLabSourceOther(fd.testingLabSourceOther || '');
    setTestingStatus(fd.testingStatus || 'Sample Collected');
    setReportShcDate(fd.reportShcDate || '');
    setSoilPh(fd.soilPh || '');
    setElectricalConductivity(fd.electricalConductivity || '');
    setOrganicCarbon(fd.organicCarbon || '');
    setAvailableNitrogen(fd.availableNitrogen || '');
    setAvailablePhosphorus(fd.availablePhosphorus || '');
    setAvailablePotassium(fd.availablePotassium || '');
    setSulphur(fd.sulphur || '');
    setMicronutrients(fd.micronutrients || '');
    setRecommendedAmendments(
      Array.isArray(fd.recommendedAmendments)
        ? fd.recommendedAmendments.includes('None')
          ? ['None']
          : fd.recommendedAmendments
        : []
    );
    setShcAttachment(parseTempFormAttachment(fd.soilHealthCardAttachment));
    setAttachmentError(null);
    setCostAllocation({
      costCategoryId: rec.costCategoryId || '',
      costCategoryName: rec.costCategoryName || '',
      costCentreId: rec.costCentreId || '',
      costCentreName: rec.costCentreName || '',
    });
    setRemarks(fd.remarks || rec.remark || '');

    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord && isSoilHealthCardActivity(externalEditRecord)) {
      handleStartEdit(externalEditRecord);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAttachmentError(null);
    const mime = (file.type || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isJpgPng =
      mime === 'image/jpeg' || mime === 'image/png' || /\.(jpg|jpeg|png)$/i.test(file.name);

    if (
      (!ALLOWED_SHC_DOC_MIMES.has(mime) && !ALLOWED_SHC_DOC_EXT_RE.test(file.name)) ||
      (!isPdf && !isJpgPng)
    ) {
      setAttachmentError('Only PDF, JPG, or PNG files are allowed for Soil Health Card.');
      return;
    }

    setAttachmentUploading(true);
    try {
      const payload = isPdf
        ? await readDocumentAttachmentFile(file)
        : await readAndOptimizePhotoFile(file);
      if (!ALLOWED_SHC_DOC_MIMES.has(payload.mimeType.toLowerCase())) {
        throw new Error('Only PDF, JPG, or PNG files are allowed for Soil Health Card.');
      }
      setShcAttachment(payload);
    } catch (err: any) {
      setAttachmentError(err?.message || 'Unable to process Soil Health Card attachment.');
    } finally {
      setAttachmentUploading(false);
    }
  };

  const requiresReportDate = SHC_STATUS_REQUIRING_REPORT_DATE.has(testingStatus);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!(geo.villageName || '').trim()) {
      setFormError('Please select Organization, Project & Geographic Hierarchy (including Village).');
      return;
    }
    if (!uniqueId.trim() && !farmerName.trim()) {
      setFormError('Please select a Beneficiary / Farmer to auto-fetch farmer details.');
      return;
    }
    if (khasraChoices.length > 1 && selectedKhasraKeys.length === 0 && !khasraNumber.trim()) {
      setFormError(
        'This farmer has multiple Khasra / Survey Numbers. Please select the applicable Khasra(s) before saving.'
      );
      return;
    }
    if (!sampleIdShcNo.trim()) {
      setFormError('Please enter Sample ID / Soil Health Card No.');
      return;
    }
    if (!sampleCollectionDate) {
      setFormError('Please select Sample Collection Date.');
      return;
    }
    if (sampleCollectionDate > todayYmd) {
      setFormError('Sample Collection Date cannot be in the future (must be <= Today).');
      return;
    }
    if (!testingLabSource.trim()) {
      setFormError('Please select Testing Lab / Source.');
      return;
    }
    if (!testingStatus.trim()) {
      setFormError('Please select Testing Status.');
      return;
    }
    if (requiresReportDate && !reportShcDate) {
      setFormError(
        `Report / SHC Date is required when Testing Status is "${testingStatus}".`
      );
      return;
    }
    if (reportShcDate && sampleCollectionDate && reportShcDate < sampleCollectionDate) {
      setFormError('Report / SHC Date must be on or after Sample Collection Date.');
      return;
    }

    const parsedRakba = totalRakbaHa.trim() ? Number(totalRakbaHa) : 0;
    if (!Number.isFinite(parsedRakba) || parsedRakba < 0) {
      setFormError('Please enter a valid Total Rakba (ha).');
      return;
    }

    const finalSoils =
      soilTypes.length > 0
        ? soilTypes
        : soilTypeManual
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

    const normalizedAmendments = recommendedAmendments.includes('None')
      ? ['None']
      : [...recommendedAmendments];

    const selectedKhasraLabels =
      selectedKhasraKeys.length > 0
        ? khasraChoices.filter((c) => selectedKhasraKeys.includes(c.key)).map((c) => c.khasra)
        : splitKhasraTokens(khasraNumber);

    const existing = editingId ? activities.find((a) => a.id === editingId) : null;
    const effectiveYear = derivedYear || getDefaultCurrentYear();

    const formData: SoilHealthCardFormData = {
      relatedFormKey: SOIL_HEALTH_CARD_FORM_KEY,
      landRecordId: selectedLandRecordIds[0] || undefined,
      selectedLandRecordIds: selectedLandRecordIds.length > 0 ? selectedLandRecordIds : undefined,
      selectedKhasras: selectedKhasraLabels.length > 0 ? selectedKhasraLabels : undefined,
      aadhaarNo: aadhaarNo.trim(),
      mobileNo: mobileNo.trim(),
      khasraNumber: khasraNumber.trim(),
      totalRakbaHa: Number(parsedRakba.toFixed(4)),
      sampleIdShcNo: sampleIdShcNo.trim(),
      sampleCollectionDate,
      samplingDepth: samplingDepth.trim(),
      soilTypes: finalSoils,
      testingLabSource: testingLabSource.trim(),
      testingLabSourceOther:
        testingLabSource === 'Other' ? testingLabSourceOther.trim() : '',
      testingStatus,
      reportShcDate: reportShcDate || '',
      soilPh,
      electricalConductivity,
      organicCarbon,
      availableNitrogen,
      availablePhosphorus,
      availablePotassium,
      sulphur,
      micronutrients,
      recommendedAmendments: normalizedAmendments,
      soilHealthCardAttachment: shcAttachment ? serializeTempFormAttachment(shcAttachment) : '',
      remarks: remarks.trim(),
    };

    const payload: Form1CRAActivity = {
      id: editingId || generateId(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      organizationId: geo.organizationId || activeOrganization?.id || undefined,
      organizationName: geo.organizationName || activeOrganization?.name || undefined,
      projectId: geo.projectId || activeProject?.id || undefined,
      projectName: geo.projectName || activeProject?.name || undefined,
      stateName: geo.stateName || undefined,
      districtName: geo.districtName || undefined,
      tehsilName: geo.tehsilName || undefined,
      blockName: geo.blockName || undefined,
      clusterName: geo.clusterName || undefined,
      gramPanchayat: (geo.gramPanchayat || '').trim(),
      villageName: (geo.villageName || '').trim(),
      village: (geo.villageName || '').trim(),
      cluster: (geo.clusterName || '').trim(),
      uniqueId: uniqueId.trim(),
      nameOfFarmer: farmerName.trim() || uniqueId.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      beneficiaryType: 'Direct',
      year: effectiveYear,
      season: 'Whole Year',
      theme: CRA_THEME_LABEL,
      activityName: SOIL_HEALTH_CARD_FORM_LABEL,
      unit1Name: 'Total Rakba (ha)',
      unit1Value: Number(parsedRakba.toFixed(4)),
      costCategoryId: costAllocation.costCategoryId || '',
      costCategoryName: costAllocation.costCategoryName || '',
      costCentreId: costAllocation.costCentreId || '',
      costCentreName: costAllocation.costCentreName || '',
      remark: remarks.trim(),
      formData,
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdate(payload);
      } else {
        await onAdd(payload);
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Soil Health Card Report right now.');
    } finally {
      setSubmitting(false);
    }
  };

  // Records scoped to Soil Health Card Reports
  const shcRecords = useMemo(
    () => activities.filter(isSoilHealthCardActivity),
    [activities]
  );

  const distinctYears = useMemo(
    () =>
      Array.from(
        new Set<string>(shcRecords.map((r) => String(r.year || '').trim()).filter(Boolean))
      ).sort((a, b) => b.localeCompare(a)),
    [shcRecords]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shcRecords.filter((r) => {
      const fd = (r.formData || {}) as Partial<SoilHealthCardFormData>;
      if (statusFilter !== 'ALL' && fd.testingStatus !== statusFilter) return false;
      if (yearFilter !== 'ALL' && r.year !== yearFilter) return false;
      if (!q) return true;
      return [
        r.uniqueId,
        r.nameOfFarmer,
        r.fatherHusbandName,
        r.projectName,
        r.stateName,
        r.districtName,
        r.blockName,
        r.gramPanchayat,
        r.village,
        r.year,
        fd.aadhaarNo,
        fd.mobileNo,
        fd.khasraNumber,
        fd.sampleIdShcNo,
        fd.testingLabSource,
        fd.testingLabSourceOther,
        fd.testingStatus,
        r.costCategoryName,
        r.costCentreName,
        ...(fd.soilTypes || []),
        ...(fd.recommendedAmendments || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [shcRecords, searchQuery, statusFilter, yearFilter]);

  const kpis = useMemo(() => {
    let totalRakba = 0;
    let reportsReady = 0;
    const uniqueFarmers = new Set<string>();
    filteredRecords.forEach((r) => {
      const fd = (r.formData || {}) as Partial<SoilHealthCardFormData>;
      totalRakba += Number(fd.totalRakbaHa ?? r.unit1Value ?? 0) || 0;
      if (SHC_STATUS_REQUIRING_REPORT_DATE.has(fd.testingStatus || '')) {
        reportsReady += 1;
      }
      if (r.uniqueId || r.nameOfFarmer) {
        uniqueFarmers.add((r.uniqueId || r.nameOfFarmer).trim().toLowerCase());
      }
    });
    return {
      total: filteredRecords.length,
      reportsReady,
      uniqueFarmers: uniqueFarmers.size,
      totalRakba,
    };
  }, [filteredRecords]);

  const handleExport = () => {
    const rows = filteredRecords.map((r, idx) => {
      const fd = (r.formData || {}) as Partial<SoilHealthCardFormData>;
      return {
        'Sr. No.': idx + 1,
        Theme: r.theme || CRA_THEME_LABEL,
        'Related Form': SOIL_HEALTH_CARD_FORM_LABEL,
        Organization: r.organizationName || '',
        Project: r.projectName || '',
        State: r.stateName || '',
        District: r.districtName || '',
        Block: r.blockName || '',
        'Gram Panchayat': r.gramPanchayat || '',
        Village: r.villageName || r.village || '',
        'Beneficiary / Farmer Unique ID': r.uniqueId || '',
        'Farmer Name': r.nameOfFarmer || '',
        'Father / Husband Name': r.fatherHusbandName || '',
        'Aadhaar Number': fd.aadhaarNo || '',
        'Mobile Number': fd.mobileNo || '',
        'Khasra / Survey Number': fd.khasraNumber || '',
        'Total Rakba (ha)': fd.totalRakbaHa ?? r.unit1Value ?? 0,
        'Sample ID / Soil Health Card No': fd.sampleIdShcNo || '',
        'Sample Collection Date': fd.sampleCollectionDate || '',
        Year: r.year || '',
        'Sampling Depth': fd.samplingDepth || '',
        'Soil Type': Array.isArray(fd.soilTypes) ? fd.soilTypes.join(', ') : '',
        'Testing Lab / Source':
          fd.testingLabSource === 'Other' && fd.testingLabSourceOther
            ? `Other (${fd.testingLabSourceOther})`
            : fd.testingLabSource || '',
        'Testing Status': fd.testingStatus || '',
        'Report / SHC Date': fd.reportShcDate || '',
        'Soil pH': fd.soilPh || '',
        'Electrical Conductivity (EC - dS/m)': fd.electricalConductivity || '',
        'Organic Carbon (OC - %)': fd.organicCarbon || '',
        'Available Nitrogen (N - kg/ha)': fd.availableNitrogen || '',
        'Available Phosphorus (P - kg/ha)': fd.availablePhosphorus || '',
        'Available Potassium (K - kg/ha)': fd.availablePotassium || '',
        'Sulphur (S - ppm / kg/ha)': fd.sulphur || '',
        'Micronutrients (ppm)': fd.micronutrients || '',
        'Recommended Amendments / Inputs': Array.isArray(fd.recommendedAmendments)
          ? fd.recommendedAmendments.join(', ')
          : '',
        'Soil Health Card Attachment': parseTempFormAttachment(fd.soilHealthCardAttachment)?.name || '',
        'Cost Category': r.costCategoryName || '',
        'Cost Centre': r.costCentreName || '',
        Remarks: fd.remarks || r.remark || '',
      };
    });
    onExportCSV(rows, 'CRA_Soil_Health_Card_Reports');
  };

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500';
  const autoInputCls =
    'w-full px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-800 bg-slate-100/90 font-medium cursor-not-allowed';
  const labelCls = 'block text-xs font-semibold text-slate-700 mb-1';

  return (
    <div className="space-y-6">
      {/* ENTRY FORM */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-teal-50 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                <FlaskConical className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId
                    ? 'Edit Soil Health Card Report'
                    : 'Soil Health Card Reports — Climate-Resilient Agriculture (CRA)'}
                </h3>
                <p className="text-[11px] text-slate-600">
                  Link Organization, Project &amp; Geographic Hierarchy and Beneficiary / Farmer to auto-fetch KYC &amp; Land Record Khasra plots, then capture Soil Health Card test parameters.
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={() => resetForm(false)}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Organizations, Projects & Geographic Hierarchy */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                1. Organizations, Projects &amp; Geographic Hierarchy
              </h4>
              <ProjectGeoLinkSelector
                value={geo}
                onChange={setGeo}
                showVillage
                showGramPanchayat
              />
            </div>

            {/* 2. Beneficiary / Farmer Lookup & Auto-Fetched Profile + Multi-Khasra Selector */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                    2. Beneficiary / Farmer Profile &amp; Land Record Auto-Fetch
                  </h4>
                </div>
                <div className="w-full sm:w-80">
                  <select
                    value={uniqueId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        clearLinkedBeneficiary();
                        return;
                      }
                      const found = beneficiaryByUniqueId.get(val.trim().toLowerCase());
                      if (found) handleSelectBeneficiary(found);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                  >
                    <option value="">
                      -- Quick Select Beneficiary / Farmer ({scopedBeneficiariesForDropdown.length}) --
                    </option>
                    {scopedBeneficiariesForDropdown.map((b) => (
                      <option key={b.id} value={b.uniqueId}>
                        #{b.uniqueId} — {b.name}
                        {b.fatherHusbandName ? ` (S/O, W/O: ${b.fatherHusbandName})` : ''}
                        {b.village ? ` · ${b.village}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <BeneficiarySearchSelect
                beneficiaries={beneficiaries}
                onSelect={handleSelectBeneficiary}
                selectedUniqueId={uniqueId}
                selectedName={farmerName}
                onClear={clearLinkedBeneficiary}
                geoFilter={geo}
                label="Search & Link Beneficiary / Farmer (Auto-fetches Aadhaar, Mobile & Land Records)"
                required={false}
              />

              {/* Interactive Multi-Khasra Picker when farmer has >1 Khasra / Survey Number */}
              {khasraChoices.length > 1 && (
                <div
                  ref={khasraPickerRef}
                  className={`p-3.5 rounded-xl border ${
                    selectedKhasraKeys.length === 0
                      ? 'bg-amber-50/80 border-amber-300'
                      : 'bg-white border-emerald-300'
                  } space-y-2.5`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Layers className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        Multiple Khasra / Survey Numbers found ({khasraChoices.length}) — select applicable Khasra(s):
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          applySelectedKhasraKeys(
                            khasraChoices.map((c) => c.key),
                            khasraChoices,
                            matchedLandRecords
                          )
                        }
                        className="font-semibold text-teal-700 hover:underline"
                      >
                        Select All
                      </button>
                      {selectedKhasraKeys.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            applySelectedKhasraKeys([], khasraChoices, matchedLandRecords)
                          }
                          className="font-semibold text-rose-600 hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Dropdown trigger + multi-select menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setKhasraPickerOpen((prev) => !prev)}
                      className="w-full min-h-[38px] px-3 py-1.5 border border-emerald-300 rounded-lg text-xs text-left bg-white hover:bg-emerald-50/40 flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        {selectedKhasraKeys.length === 0 ? (
                          <span className="text-amber-800 font-medium">
                            -- Select one or more Khasra / Survey Numbers to auto-fetch Rakba &amp; Soil Type --
                          </span>
                        ) : (
                          khasraChoices
                            .filter((c) => selectedKhasraKeys.includes(c.key))
                            .map((item) => (
                              <span
                                key={item.key}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-mono text-[11px] font-semibold"
                              >
                                <span>Khasra {item.khasra}</span>
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    toggleKhasraChoice(item.key);
                                  }}
                                  onKeyDown={(ev) => {
                                    if (ev.key === 'Enter' || ev.key === ' ') {
                                      ev.preventDefault();
                                      ev.stopPropagation();
                                      toggleKhasraChoice(item.key);
                                    }
                                  }}
                                  className="hover:text-rose-700 cursor-pointer"
                                  aria-label={`Remove Khasra ${item.khasra}`}
                                >
                                  <X className="w-3 h-3" />
                                </span>
                              </span>
                            ))
                        )}
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          khasraPickerOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {khasraPickerOpen && (
                      <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto p-1.5 space-y-1">
                        {khasraChoices.map((choice) => {
                          const checked = selectedKhasraKeys.includes(choice.key);
                          return (
                            <label
                              key={choice.key}
                              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer ${
                                checked
                                  ? 'bg-emerald-50 text-emerald-950 font-semibold'
                                  : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleKhasraChoice(choice.key)}
                                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                />
                                <span className="font-mono font-bold">Khasra {choice.khasra}</span>
                                <span className="text-[11px] text-slate-500 truncate">
                                  ({choice.totalLandHoldingHa.toFixed(2)} ha ·{' '}
                                  {choice.soilTypes.join(', ') || 'Soil N/A'})
                                </span>
                              </span>
                              {checked && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {linkedBeneficiary && matchedLandRecords.length === 0 && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>
                    No linked Land Record found in <strong>Land Records Detail</strong> for #{uniqueId}. You can enter Khasra / Survey Number, Total Rakba, and Soil Type manually below.
                  </span>
                </div>
              )}

              {/* Auto-Fetched Farmer & Land Record Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Beneficiary / Farmer Unique ID */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Beneficiary / Farmer Unique ID <span className="text-rose-500">*</span>
                    </label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={uniqueId}
                    readOnly={Boolean(linkedBeneficiary)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUniqueId(val);
                      const matched = beneficiaryByUniqueId.get(val.trim().toLowerCase());
                      if (matched) handleSelectBeneficiary(matched);
                    }}
                    placeholder="Auto-fetched Unique ID"
                    className={`${linkedBeneficiary ? autoInputCls : inputCls} font-mono`}
                  />
                  {farmerName && (
                    <p className="mt-0.5 text-[10px] text-emerald-800 font-semibold truncate">
                      Farmer: {farmerName}
                    </p>
                  )}
                </div>

                {/* Father / Husband Name */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Father / Husband Name
                    </label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={
                      linkedBeneficiary
                        ? linkedBeneficiary.fatherHusbandName || ''
                        : fatherHusbandName
                    }
                    readOnly={Boolean(linkedBeneficiary)}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      setFatherHusbandName(e.target.value);
                    }}
                    placeholder="Auto-fetched Father / Husband Name"
                    className={linkedBeneficiary ? autoInputCls : inputCls}
                  />
                </div>

                {/* Aadhaar Number */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Aadhaar Number</label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={linkedBeneficiary ? linkedBeneficiary.aadhaarNo || '' : aadhaarNo}
                    readOnly={Boolean(linkedBeneficiary)}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      setAadhaarNo(e.target.value.replace(/\D/g, '').slice(0, 12));
                    }}
                    placeholder="Auto-fetched 12-digit Aadhaar"
                    className={`${linkedBeneficiary ? autoInputCls : inputCls} font-mono`}
                  />
                </div>

                {/* Mobile Number */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Mobile Number</label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={linkedBeneficiary ? linkedBeneficiary.mobileNo || '' : mobileNo}
                    readOnly={Boolean(linkedBeneficiary)}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      setMobileNo(e.target.value.replace(/\D/g, '').slice(0, 10));
                    }}
                    placeholder="Auto-fetched 10-digit Mobile"
                    className={`${linkedBeneficiary ? autoInputCls : inputCls} font-mono`}
                  />
                </div>

                {/* Khasra / Survey Number */}
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Khasra / Survey Number
                      {khasraChoices.length > 1 && <span className="text-rose-500"> *</span>}
                    </label>
                    {selectedKhasraKeys.length > 0 && (
                      <span className="text-[10px] font-semibold text-emerald-700">
                        Auto-fetched ({selectedKhasraKeys.length} selected)
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={khasraNumber}
                    readOnly={khasraChoices.length > 0}
                    onChange={(e) => setKhasraNumber(e.target.value)}
                    placeholder={
                      khasraChoices.length > 1
                        ? 'Select Khasra(s) from the picker above'
                        : 'Auto-fetched from Land Records'
                    }
                    className={`${khasraChoices.length > 0 ? autoInputCls : inputCls} font-mono`}
                  />
                </div>

                {/* Total Rakba (ha) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Total Rakba (ha)</label>
                    {hasAutoRakba && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={totalRakbaHa}
                    readOnly={hasAutoRakba}
                    onChange={(e) => setTotalRakbaHa(e.target.value)}
                    placeholder="Auto-fetched Total Rakba (ha)"
                    className={`${hasAutoRakba ? autoInputCls : inputCls} font-mono`}
                  />
                </div>

                {/* Soil Type */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Soil Type</label>
                    {hasAutoSoil && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={soilTypeManual}
                    readOnly={hasAutoSoil}
                    onChange={(e) => {
                      setSoilTypeManual(e.target.value);
                      setSoilTypes(
                        e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                      );
                    }}
                    placeholder="Auto-fetched Soil Type(s)"
                    className={hasAutoSoil ? autoInputCls : inputCls}
                  />
                </div>
              </div>
            </div>

            {/* 3. Soil Sampling, Lab Source & Report Timeline */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                3. Sample Details, Testing Lab &amp; Report Status
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>
                    Sample ID / Soil Health Card No <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={sampleIdShcNo}
                    onChange={(e) => setSampleIdShcNo(e.target.value)}
                    placeholder="e.g., SHC-2026-0418"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Sample Collection Date <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[10px] font-medium text-slate-500">≤ Today</span>
                  </div>
                  <input
                    type="date"
                    required
                    max={todayYmd}
                    value={sampleCollectionDate}
                    onChange={(e) => setSampleCollectionDate(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Year</label>
                    <span className="text-[10px] font-semibold text-teal-700">
                      Auto (Collection Date)
                    </span>
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={derivedYear}
                    placeholder="Auto from Sample Date"
                    className={`${autoInputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelCls}>Sampling Depth</label>
                  <input
                    type="text"
                    list="shc-sampling-depth-list"
                    value={samplingDepth}
                    onChange={(e) => setSamplingDepth(e.target.value)}
                    placeholder="e.g., 0–15 cm (Plough Layer)"
                    className={inputCls}
                  />
                  <datalist id="shc-sampling-depth-list">
                    {SHC_SAMPLING_DEPTH_SUGGESTIONS.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <ManagedDropdown
                    fieldKey="cra_soil_health_card.testing_lab_source"
                    label="Testing Lab / Source"
                    value={testingLabSource}
                    onChange={setTestingLabSource}
                    defaultOptions={[...SHC_TESTING_LAB_OPTIONS]}
                    required
                    placeholder="-- Select Testing Lab / Source --"
                    accentRingClass="focus:ring-teal-500"
                  />
                  {testingLabSource === 'Other' && (
                    <input
                      type="text"
                      value={testingLabSourceOther}
                      onChange={(e) => setTestingLabSourceOther(e.target.value)}
                      placeholder="Specify Testing Lab / Source name..."
                      className={inputCls}
                    />
                  )}
                </div>

                <div>
                  <label className={labelCls}>
                    Testing Status <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={testingStatus}
                    onChange={(e) => setTestingStatus(e.target.value)}
                    className={inputCls}
                  >
                    {SHC_TESTING_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Report / SHC Date{' '}
                      {requiresReportDate && <span className="text-rose-500">*</span>}
                    </label>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        requiresReportDate
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {requiresReportDate ? 'Required (≥ Collection Date)' : 'Optional'}
                    </span>
                  </div>
                  <input
                    type="date"
                    required={requiresReportDate}
                    min={sampleCollectionDate || undefined}
                    value={reportShcDate}
                    onChange={(e) => setReportShcDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* 4. Soil Health Parameters & Recommended Amendments */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                4. Soil Nutrient Parameters &amp; Recommended Amendments
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>Soil pH</label>
                  <select
                    value={soilPh}
                    onChange={(e) => setSoilPh(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Soil pH --</option>
                    {SHC_SOIL_PH_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Electrical Conductivity (EC - dS/m)</label>
                  <select
                    value={electricalConductivity}
                    onChange={(e) => setElectricalConductivity(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select EC Level --</option>
                    {SHC_EC_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Organic Carbon (OC - %)</label>
                  <select
                    value={organicCarbon}
                    onChange={(e) => setOrganicCarbon(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Organic Carbon --</option>
                    {SHC_ORGANIC_CARBON_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Available Nitrogen (N - kg/ha)</label>
                  <select
                    value={availableNitrogen}
                    onChange={(e) => setAvailableNitrogen(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Nitrogen (N) --</option>
                    {SHC_NPK_LEVEL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Available Phosphorus (P - kg/ha)</label>
                  <select
                    value={availablePhosphorus}
                    onChange={(e) => setAvailablePhosphorus(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Phosphorus (P) --</option>
                    {SHC_NPK_LEVEL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Available Potassium (K - kg/ha)</label>
                  <select
                    value={availablePotassium}
                    onChange={(e) => setAvailablePotassium(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Potassium (K) --</option>
                    {SHC_NPK_LEVEL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Sulphur (S - ppm / kg/ha)</label>
                  <select
                    value={sulphur}
                    onChange={(e) => setSulphur(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Sulphur (S) --</option>
                    {SHC_SULPHUR_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Micronutrients (ppm)</label>
                  <select
                    value={micronutrients}
                    onChange={(e) => setMicronutrients(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Micronutrients --</option>
                    {SHC_MICRONUTRIENTS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <MultiSelectDropdown
                fieldKey="cra_soil_health_card.recommended_amendments"
                label="Recommended Amendments / Inputs (Multi-Select)"
                options={[...SHC_RECOMMENDED_AMENDMENTS_OPTIONS]}
                selected={recommendedAmendments}
                onChange={setRecommendedAmendments}
                badgeText={
                  recommendedAmendments.includes('None')
                    ? 'None (Others disabled)'
                    : recommendedAmendments.length > 0
                      ? `${recommendedAmendments.length} selected`
                      : undefined
                }
                placeholder="-- Select Recommended Amendments / Inputs --"
                searchPlaceholder="Search amendments or inputs..."
                exclusiveOption="None"
                disableOthersWhenExclusive
              />
            </div>

            {/* 5. Soil Health Card Attachment & Remarks */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                5. Soil Health Card Attachment (PDF, JPG, PNG) &amp; Remarks
              </h4>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-800">
                      Soil Health Card — Attachment (PDF, JPG, PNG)
                    </label>
                    <span className="text-[10px] text-slate-500 font-medium">Max 5 MB</span>
                  </div>

                  <input
                    ref={attachmentInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    onChange={handleAttachmentUpload}
                    className="hidden"
                  />

                  <button
                    type="button"
                    disabled={attachmentUploading}
                    onClick={() => attachmentInputRef.current?.click()}
                    className="w-full px-3 py-2 bg-white hover:bg-teal-50 border border-slate-300 hover:border-teal-300 text-slate-800 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <Upload className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>
                      {attachmentUploading
                        ? 'Processing File...'
                        : shcAttachment
                          ? 'Replace Soil Health Card (PDF / JPG / PNG)'
                          : 'Upload Soil Health Card (PDF / JPG / PNG)'}
                    </span>
                  </button>

                  {shcAttachment && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span
                          className="text-[11px] font-semibold text-emerald-900 truncate flex-1"
                          title={shcAttachment.name}
                        >
                          {shcAttachment.name}
                        </span>
                        {shcAttachment.size > 0 && (
                          <span className="text-[10px] text-emerald-700 font-mono shrink-0">
                            {formatFileSize(shcAttachment.size)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setPreviewAttachment(shcAttachment)}
                            className="text-[11px] text-blue-700 hover:underline font-semibold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadTempFormAttachment(shcAttachment)}
                            className="text-[11px] text-slate-700 hover:underline font-semibold inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShcAttachment(null)}
                          className="text-[11px] text-rose-600 hover:underline font-semibold inline-flex items-center gap-0.5"
                        >
                          <X className="w-3 h-3" />
                          Remove
                        </button>
                      </div>
                    </div>
                  )}

                  {attachmentError && (
                    <p className="text-[11px] text-rose-600 font-medium">{attachmentError}</p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Remarks / Field Observations</label>
                  <textarea
                    rows={4}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Notes on sample depth, soil condition, lab reference, or farmer advisory..."
                    className={inputCls}
                  />
                </div>
              </div>

              <CostAllocationFields
                compact
                moduleScope={['Projects & Activities', 'Beneficiary & Inputs']}
                organizationId={geo.organizationId || activeOrganization?.id}
                value={costAllocation}
                onChange={setCostAllocation}
                costCategories={costCategories}
                costCentres={costCentres}
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => resetForm(false)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="submit"
                disabled={submitting || attachmentUploading}
                className="px-5 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Soil Health Card Report'
                    : 'Save Soil Health Card Report'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SOIL HEALTH CARD REPORTS REGISTER */}
      {!hideSummaryTable && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total SHC Samples</span>
                <FlaskConical className="w-4 h-4 text-teal-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {kpis.total}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Reports / SHC Issued</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
                {kpis.reportsReady}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Unique Farmers</span>
                <UserCheck className="w-4 h-4 text-blue-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-blue-700 tabular-nums">
                {kpis.uniqueFarmers}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Sampled Rakba</span>
                <FileSpreadsheet className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums">
                {kpis.totalRakba.toFixed(2)} <span className="text-xs font-semibold">ha</span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-teal-600" />
                  <span>Soil Health Card Reports Register</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {filteredRecords.length}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Theme: Climate-Resilient Agriculture (CRA)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search farmer, Sample ID, Khasra..."
                      className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white w-56 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700"
                  >
                    <option value="ALL">All Statuses</option>
                    {SHC_TESTING_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  {distinctYears.length > 0 && (
                    <select
                      value={yearFilter}
                      onChange={(e) => setYearFilter(e.target.value)}
                      className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700"
                    >
                      <option value="ALL">All Years</option>
                      {distinctYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleExport}
                  disabled={filteredRecords.length === 0}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Farmer &amp; Geography</th>
                    <th className="py-2.5 px-3 font-bold">Khasra &amp; Soil</th>
                    <th className="py-2.5 px-3 font-bold">Sample &amp; Lab Status</th>
                    <th className="py-2.5 px-3 font-bold">Soil Parameters</th>
                    <th className="py-2.5 px-3 font-bold">Recommendations &amp; Card</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No Soil Health Card Reports yet. Submit an entry above to start tracking.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((r) => {
                      const fd = (r.formData || {}) as Partial<SoilHealthCardFormData>;
                      const cardFile = parseTempFormAttachment(fd.soilHealthCardAttachment);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 align-top min-w-[200px]">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span>{r.nameOfFarmer || '—'}</span>
                              {r.uniqueId && (
                                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  #{r.uniqueId}
                                </span>
                              )}
                            </div>
                            {r.fatherHusbandName && (
                              <div className="text-[11px] text-slate-600">
                                S/O, W/O: {r.fatherHusbandName}
                              </div>
                            )}
                            {(fd.mobileNo || fd.aadhaarNo) && (
                              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                {fd.mobileNo ? `Mob: ${fd.mobileNo}` : ''}
                                {fd.mobileNo && fd.aadhaarNo ? ' · ' : ''}
                                {fd.aadhaarNo ? `Aadhaar: ${fd.aadhaarNo}` : ''}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {[r.villageName || r.village, r.gramPanchayat, r.blockName, r.districtName]
                                .filter(Boolean)
                                .join(', ')}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[155px]">
                            <div className="font-mono font-semibold text-slate-800">
                              Khasra: {fd.khasraNumber || '—'}
                            </div>
                            <div className="text-[11px] font-mono font-bold text-emerald-700">
                              {(Number(fd.totalRakbaHa ?? r.unit1Value ?? 0) || 0).toFixed(2)} ha
                            </div>
                            {Array.isArray(fd.soilTypes) && fd.soilTypes.length > 0 && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                Soil: {fd.soilTypes.join(', ')}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[190px] space-y-1">
                            <div className="font-mono font-bold text-slate-900">
                              {fd.sampleIdShcNo || '—'}
                            </div>
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold border ${getTestingStatusBadgeClass(
                                fd.testingStatus || ''
                              )}`}
                            >
                              {fd.testingStatus || '—'}
                            </span>
                            <div className="text-[10px] text-slate-600">
                              Collected: {fd.sampleCollectionDate || '—'} ({r.year || '—'})
                            </div>
                            {fd.reportShcDate && (
                              <div className="text-[10px] text-emerald-700 font-semibold">
                                Report: {fd.reportShcDate}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[190px] space-y-0.5 text-[11px]">
                            <div>
                              <span className="text-slate-500">pH: </span>
                              <span className="font-semibold text-slate-800">{fd.soilPh || '—'}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">EC: </span>
                              <span className="text-slate-800">{fd.electricalConductivity || '—'}</span>
                              {' · '}
                              <span className="text-slate-500">OC: </span>
                              <span className="text-slate-800">{fd.organicCarbon || '—'}</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-600">
                              N: {fd.availableNitrogen || '—'} | P: {fd.availablePhosphorus || '—'} | K:{' '}
                              {fd.availablePotassium || '—'}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[180px]">
                            {Array.isArray(fd.recommendedAmendments) &&
                            fd.recommendedAmendments.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {fd.recommendedAmendments.map((item) => (
                                  <span
                                    key={item}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                                  >
                                    {item}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[11px]">—</span>
                            )}
                            {(r.costCategoryName || r.costCentreName) && (
                              <div className="mt-1 inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-100 text-[10px] font-medium text-indigo-800">
                                <span>{r.costCategoryName || 'Cost'}</span>
                                {r.costCentreName && <span>→ {r.costCentreName}</span>}
                              </div>
                            )}
                            {cardFile && (
                              <button
                                type="button"
                                onClick={() => setPreviewAttachment(cardFile)}
                                className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:underline"
                              >
                                <FileText className="w-3 h-3" />
                                View Soil Health Card
                              </button>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingRecord(r)}
                                className="p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded"
                                title="View Details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {!hideEntryForm && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(r)}
                                  className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                  title="Edit Entry"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => onDelete(r.id)}
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                  title="Delete Entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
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
        </div>
      )}

      {/* VIEW DETAILS MODAL */}
      {viewingRecord &&
        (() => {
          const fd = (viewingRecord.formData || {}) as Partial<SoilHealthCardFormData>;
          const cardFile = parseTempFormAttachment(fd.soilHealthCardAttachment);
          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-5 py-3.5 bg-teal-50 border-b border-teal-200 flex items-center justify-between shrink-0">
                  <h4 className="text-sm font-bold text-slate-900">
                    Soil Health Card Report — {viewingRecord.nameOfFarmer} (#{viewingRecord.uniqueId})
                  </h4>
                  <button
                    type="button"
                    onClick={() => setViewingRecord(null)}
                    className="p-1 rounded-lg text-slate-700 hover:bg-white/60"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-4 overflow-y-auto text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {[
                      ['Project', viewingRecord.projectName || '—'],
                      ['State', viewingRecord.stateName || '—'],
                      ['District', viewingRecord.districtName || '—'],
                      ['Block', viewingRecord.blockName || '—'],
                      ['Gram Panchayat', viewingRecord.gramPanchayat || '—'],
                      ['Village', viewingRecord.villageName || viewingRecord.village || '—'],
                      ['Farmer Unique ID', viewingRecord.uniqueId || '—'],
                      ['Farmer Name', viewingRecord.nameOfFarmer || '—'],
                      ['Father / Husband Name', viewingRecord.fatherHusbandName || '—'],
                      ['Aadhaar Number', fd.aadhaarNo || '—'],
                      ['Mobile Number', fd.mobileNo || '—'],
                      ['Khasra / Survey No.', fd.khasraNumber || '—'],
                      [
                        'Total Rakba (ha)',
                        `${(Number(fd.totalRakbaHa ?? viewingRecord.unit1Value ?? 0) || 0).toFixed(2)} ha`,
                      ],
                      [
                        'Soil Type',
                        Array.isArray(fd.soilTypes) && fd.soilTypes.length > 0
                          ? fd.soilTypes.join(', ')
                          : '—',
                      ],
                      ['Sample ID / SHC No.', fd.sampleIdShcNo || '—'],
                      ['Sample Collection Date', fd.sampleCollectionDate || '—'],
                      ['Year', viewingRecord.year || '—'],
                      ['Sampling Depth', fd.samplingDepth || '—'],
                      [
                        'Testing Lab / Source',
                        fd.testingLabSource === 'Other' && fd.testingLabSourceOther
                          ? `Other (${fd.testingLabSourceOther})`
                          : fd.testingLabSource || '—',
                      ],
                      ['Testing Status', fd.testingStatus || '—'],
                      ['Report / SHC Date', fd.reportShcDate || '—'],
                      ['Soil pH', fd.soilPh || '—'],
                      ['EC (dS/m)', fd.electricalConductivity || '—'],
                      ['Organic Carbon (%)', fd.organicCarbon || '—'],
                      ['Available Nitrogen (N)', fd.availableNitrogen || '—'],
                      ['Available Phosphorus (P)', fd.availablePhosphorus || '—'],
                      ['Available Potassium (K)', fd.availablePotassium || '—'],
                      ['Sulphur (S)', fd.sulphur || '—'],
                      ['Micronutrients', fd.micronutrients || '—'],
                      ['Cost Category', viewingRecord.costCategoryName || '—'],
                      ['Cost Centre', viewingRecord.costCentreName || '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                        <div className="text-[10px] font-bold uppercase text-slate-500">{k}</div>
                        <div className="mt-0.5 font-semibold text-slate-900 break-words">{v}</div>
                      </div>
                    ))}
                  </div>

                  <div className="p-2.5 rounded-lg bg-teal-50/50 border border-teal-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Recommended Amendments / Inputs
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {Array.isArray(fd.recommendedAmendments) && fd.recommendedAmendments.length > 0
                        ? fd.recommendedAmendments.join(', ')
                        : '—'}
                    </div>
                  </div>

                  {(fd.remarks || viewingRecord.remark) && (
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Remarks</div>
                      <div className="mt-0.5 text-slate-800">
                        {fd.remarks || viewingRecord.remark}
                      </div>
                    </div>
                  )}

                  {cardFile && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-teal-700" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase text-slate-500">
                            Soil Health Card Attachment
                          </div>
                          <div className="font-semibold text-slate-900 truncate">
                            {cardFile.name}
                            {cardFile.size > 0 && (
                              <span className="ml-1.5 text-[10px] font-mono text-slate-500">
                                ({formatFileSize(cardFile.size)})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewAttachment(cardFile)}
                          className="px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 rounded text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadTempFormAttachment(cardFile)}
                          className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewingRecord(null)}
                    className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* ATTACHMENT PREVIEW MODAL (PDF / JPG / PNG) */}
      {previewAttachment && (
        <div className="fixed inset-0 z-[55] bg-slate-900/70 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 truncate">
                Soil Health Card — {previewAttachment.name}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadTempFormAttachment(previewAttachment)}
                  className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="p-1 text-slate-600 hover:bg-slate-200 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-slate-50 min-h-[360px]">
              {previewAttachment.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewAttachment.dataUrl}
                  title={previewAttachment.name}
                  className="w-full h-[70vh] rounded border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.name}
                  className="max-w-full max-h-[70vh] object-contain rounded border border-slate-200 shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
