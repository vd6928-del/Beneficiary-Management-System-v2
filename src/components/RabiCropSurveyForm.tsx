/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ClipboardList,
  Download,
  Droplets,
  Edit2,
  Eye,
  Lock,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Beneficiary,
  LandRecord,
  RabiCropEntry,
  RabiCropSurveyRecord,
  RabiIrrigationSystem,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { canEditRecordForProfile } from '../lib/roles';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import RecordDetailModal from './RecordDetailModal';
import {
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  YEAR_OPTIONS,
  formatYearFY,
  useGeoSelectionResolver,
  type ProjectGeoSelection,
} from './FormFieldControls';

export const RABI_AREA_IN_OTHER_USE_OPTIONS = [
  'Horticulture',
  'Grassland',
  'Plantation',
  'Other Use',
] as const;

export const RABI_SURVEY_CROP_OPTIONS = [
  'Wheat',
  'Chickpea (Gram)',
  'Field Pea (Batri / Matar)',
  'Lentil (Masoor)',
  'Barley',
  'Oat',
  'Mustard',
  'Rapeseed (Toria)',
  'Coriander',
  'Cumin',
  'Linseed (Flaxseed)',
  'Safflower',
  'Potato',
  'Onion',
  'Garlic',
  'Vegetables',
  'Fenugreek (Methi)',
  'Fallow',
  'Other',
] as const;

export const RABI_IRRIGATION_SYSTEM_OPTIONS: readonly Exclude<RabiIrrigationSystem, ''>[] = [
  'Individual',
  'Collective',
  'Unirrigated (Rainfed)',
];

export const RABI_IRRIGATION_SOURCE_OPTIONS = [
  'Dug well',
  'Tubewell',
  'River',
  'Farm Pond',
  'Check Dam',
  'Earthen Check Dam',
  'Other',
  'None',
] as const;

export const RABI_IRRIGATION_SUPPORTED_BY_OPTIONS = [
  'Self-Initiated',
  'Panchayat / Other Bodies',
  'NGO/Project',
] as const;

interface RabiCropEntryDraft {
  cropName: string;
  otherCropName?: string;
  areaInput: string;
}

interface RabiCropSurveyFormProps {
  rabiCropSurveys: RabiCropSurveyRecord[];
  beneficiaries: Beneficiary[];
  landRecords: LandRecord[];
  onAdd: (record: RabiCropSurveyRecord) => Promise<void> | void;
  onUpdate: (record: RabiCropSurveyRecord) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: RabiCropSurveyRecord | null;
  onClearExternalEdit?: () => void;
}

function getDefaultSurveyYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function parseNonNegNumber(raw: string | number | undefined | null): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  }
  const s = String(raw ?? '').trim();
  if (!s) return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatArea(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  const rounded = Number(value.toFixed(4));
  return rounded.toFixed(2);
}

function formatInr(value: number): string {
  if (!Number.isFinite(value)) return '₹0';
  const sign = value < 0 ? '-' : '';
  return `${sign}₹${Math.abs(value).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export default function RabiCropSurveyForm({
  rabiCropSurveys,
  beneficiaries,
  landRecords,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord = null,
  onClearExternalEdit,
}: RabiCropSurveyFormProps) {
  const { profile, permissions } = useAuth();
  const { showToast } = useToast();
  const resolveGeo = useGeoSelectionResolver();

  const canEdit = Boolean(permissions?.canEdit);

  // 1. Organizations, Projects & Geographic Hierarchy (Compulsory)
  const [geoSelection, setGeoSelection] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);

  // 2. Beneficiary / Farmer auto-fetched details
  const [uniqueId, setUniqueId] = useState('');
  const [farmerName, setFarmerName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [category, setCategory] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');

  // 3. Survey Period & Land / Khasra details
  const [surveyYear, setSurveyYear] = useState<string>(getDefaultSurveyYear());
  const [selectedLandRecordId, setSelectedLandRecordId] = useState('');
  const [khasraNumber, setKhasraNumber] = useState('');
  const [landOwnership, setLandOwnership] = useState('');
  const [soilType, setSoilType] = useState('');
  const [totalAreaInput, setTotalAreaInput] = useState('');

  // 4. Area Allocation
  const [totalAreaSownInput, setTotalAreaSownInput] = useState('');
  const [otherUseTypes, setOtherUseTypes] = useState<string[]>([]);
  const [otherUseAreaInputs, setOtherUseAreaInputs] = useState<Record<string, string>>({});
  const [otherUseDropdownOpen, setOtherUseDropdownOpen] = useState(false);
  const otherUseDropdownRef = useRef<HTMLDivElement | null>(null);

  // 5. Crops Sown
  const [numberOfCropsInput, setNumberOfCropsInput] = useState('');
  const [cropEntries, setCropEntries] = useState<RabiCropEntryDraft[]>([]);
  const [cropDropdownOpen, setCropDropdownOpen] = useState(false);
  const [cropSearchQuery, setCropSearchQuery] = useState('');
  const cropDropdownRef = useRef<HTMLDivElement | null>(null);

  // 6. Irrigation System, Sources, Types & Source-Wise Area
  const [irrigationSystem, setIrrigationSystem] = useState<RabiIrrigationSystem>('');
  const [irrigationSources, setIrrigationSources] = useState<string[]>([]);
  const [irrigationSourceDropdownOpen, setIrrigationSourceDropdownOpen] = useState(false);
  const irrigationSourceDropdownRef = useRef<HTMLDivElement | null>(null);
  const [otherIrrigationSourceName, setOtherIrrigationSourceName] = useState('');

  const [irrigatedSprinklerInput, setIrrigatedSprinklerInput] = useState('');
  const [irrigatedDripInput, setIrrigatedDripInput] = useState('');
  const [irrigatedRaingunInput, setIrrigatedRaingunInput] = useState('');
  const [irrigatedSurfaceFloodInput, setIrrigatedSurfaceFloodInput] = useState('');

  const [sourceDugWellInput, setSourceDugWellInput] = useState('');
  const [sourceTubewellInput, setSourceTubewellInput] = useState('');
  const [sourceRiverInput, setSourceRiverInput] = useState('');
  const [sourceFarmPondInput, setSourceFarmPondInput] = useState('');
  const [sourceCheckDamInput, setSourceCheckDamInput] = useState('');
  const [sourceEarthenCheckDamInput, setSourceEarthenCheckDamInput] = useState('');
  const [sourceOtherStructureInput, setSourceOtherStructureInput] = useState('');

  const [irrigationSupportedBy, setIrrigationSupportedBy] = useState('');

  // 7. Production & Harvest Economics
  const [totalProductionInput, setTotalProductionInput] = useState('');
  const [grossValueInput, setGrossValueInput] = useState('');
  const [costOfCultivationInput, setCostOfCultivationInput] = useState('');

  // UI & Table state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<RabiCropSurveyRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [tableYearFilter, setTableYearFilter] = useState('');
  const [tableVillageFilter, setTableVillageFilter] = useState('');
  const [tableFamilyFilter, setTableFamilyFilter] = useState('');

  // Outside click / Escape handlers for multiselect dropdowns
  useEffect(() => {
    if (!otherUseDropdownOpen) return;
    const onMouseDown = (ev: MouseEvent) => {
      if (
        otherUseDropdownRef.current &&
        !otherUseDropdownRef.current.contains(ev.target as Node)
      ) {
        setOtherUseDropdownOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOtherUseDropdownOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [otherUseDropdownOpen]);

  useEffect(() => {
    if (!cropDropdownOpen) return;
    const onMouseDown = (ev: MouseEvent) => {
      if (
        cropDropdownRef.current &&
        !cropDropdownRef.current.contains(ev.target as Node)
      ) {
        setCropDropdownOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCropDropdownOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [cropDropdownOpen]);

  useEffect(() => {
    if (!irrigationSourceDropdownOpen) return;
    const onMouseDown = (ev: MouseEvent) => {
      if (
        irrigationSourceDropdownRef.current &&
        !irrigationSourceDropdownRef.current.contains(ev.target as Node)
      ) {
        setIrrigationSourceDropdownOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIrrigationSourceDropdownOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [irrigationSourceDropdownOpen]);

  // Matching Land Records for the selected beneficiary
  const beneficiaryLandRecords = useMemo(() => {
    const cleanUid = uniqueId.trim().toLowerCase();
    const cleanName = farmerName.trim().toLowerCase();
    if (!cleanUid && !cleanName) return [];
    const byUid = cleanUid
      ? landRecords.filter(
          (lr) => String(lr.uniqueId ?? '').trim().toLowerCase() === cleanUid
        )
      : [];
    if (byUid.length > 0) return byUid;
    if (!cleanName) return [];
    return landRecords.filter((lr) => {
      const lrName = String(lr.farmerName ?? '').trim().toLowerCase();
      if (lrName !== cleanName) return false;
      if (geoSelection.villageName && lr.village) {
        return lr.village.trim().toLowerCase() === geoSelection.villageName.trim().toLowerCase();
      }
      return true;
    });
  }, [landRecords, uniqueId, farmerName, geoSelection.villageName]);

  const linkedLandRecord = useMemo(
    () => beneficiaryLandRecords.find((lr) => lr.id === selectedLandRecordId) || null,
    [beneficiaryLandRecords, selectedLandRecordId]
  );

  // Derived area & crop lock states
  const totalAreaHa = useMemo(() => {
    if (linkedLandRecord) {
      const hold = parseNonNegNumber(linkedLandRecord.totalLandHoldingHa);
      return hold > 0 ? hold : parseNonNegNumber(linkedLandRecord.cultivableAreaHa);
    }
    return parseNonNegNumber(totalAreaInput);
  }, [linkedLandRecord, totalAreaInput]);

  const hasFallowCropSelected = useMemo(
    () => cropEntries.some((c) => c.cropName.trim().toLowerCase() === 'fallow'),
    [cropEntries]
  );

  const parsedNumCrops = useMemo(() => {
    const s = numberOfCropsInput.trim();
    if (!s) return null;
    const n = Math.floor(Number(s));
    return Number.isFinite(n) && n >= 0 ? Math.min(20, n) : null;
  }, [numberOfCropsInput]);

  // Rule: Number of crop sown = 0 OR Crop Name = Fallow -> Sown, Irrigated & Production locked to 0
  const isSownAreaLockedToZero = parsedNumCrops === 0 || hasFallowCropSelected;

  const totalAreaSownHa = useMemo(() => {
    if (isSownAreaLockedToZero) return 0;
    return parseNonNegNumber(totalAreaSownInput);
  }, [isSownAreaLockedToZero, totalAreaSownInput]);

  const isSownAreaExplicitlyZero = useMemo(() => {
    if (isSownAreaLockedToZero) return true;
    const trimmed = totalAreaSownInput.trim();
    if (!trimmed) return false;
    return parseNonNegNumber(trimmed) === 0;
  }, [isSownAreaLockedToZero, totalAreaSownInput]);

  const otherUseAreaBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const opt of otherUseTypes) {
      map[opt] = Number(parseNonNegNumber(otherUseAreaInputs[opt]).toFixed(4));
    }
    return map;
  }, [otherUseTypes, otherUseAreaInputs]);

  const totalAreaInOtherUseHa = useMemo(() => {
    let sum = 0;
    for (const opt of otherUseTypes) {
      sum += otherUseAreaBreakdown[opt] || 0;
    }
    return Number(sum.toFixed(4));
  }, [otherUseTypes, otherUseAreaBreakdown]);

  const combinedUsedAreaHa = Number((totalAreaSownHa + totalAreaInOtherUseHa).toFixed(4));
  const rawFallowAreaHa = Number((totalAreaHa - combinedUsedAreaHa).toFixed(4));
  const fallowAreaHa = Math.max(0, rawFallowAreaHa);
  const sownExceedsTotal = totalAreaHa > 0 && totalAreaSownHa - totalAreaHa > 1e-6;
  const combinedExceedsTotal = totalAreaHa > 0 && combinedUsedAreaHa - totalAreaHa > 1e-6;

  // Derived per-crop area allocation & duplicate crop checks
  const totalCropAllocatedAreaHa = useMemo(() => {
    if (isSownAreaLockedToZero) return 0;
    let sum = 0;
    for (const entry of cropEntries) {
      if (!entry.cropName.trim() || entry.cropName.trim().toLowerCase() === 'fallow') continue;
      sum += parseNonNegNumber(entry.areaInput);
    }
    return Number(sum.toFixed(4));
  }, [cropEntries, isSownAreaLockedToZero]);

  const cropAreasExceedSown =
    !isSownAreaLockedToZero &&
    totalAreaSownHa > 0 &&
    totalCropAllocatedAreaHa - totalAreaSownHa > 1e-6;

  const remainingCropAreaHa = Number(
    Math.max(0, totalAreaSownHa - totalCropAllocatedAreaHa).toFixed(4)
  );

  const duplicateCropNames = useMemo(() => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const entry of cropEntries) {
      const trimmed = entry.cropName.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) {
        dupes.add(trimmed);
      } else {
        seen.add(key);
      }
    }
    return Array.from(dupes);
  }, [cropEntries]);

  // Derived Irrigation Rules
  const isRainfed = irrigationSystem === 'Unirrigated (Rainfed)';
  const hasNoneSource = useMemo(
    () => irrigationSources.some((s) => s.toLowerCase() === 'none'),
    [irrigationSources]
  );
  const isIrrigationLockedZero = isSownAreaLockedToZero || isRainfed || hasNoneSource;
  const hideSourceOfIrrigation = isRainfed || isSownAreaLockedToZero;
  const hideIrrigationSupportedBy = isIrrigationLockedZero;

  const selectedSourceSet = useMemo(
    () => new Set(irrigationSources.map((s) => s.toLowerCase())),
    [irrigationSources]
  );

  // Irrigation Type numeric values
  const irrigatedSprinklerHa = isIrrigationLockedZero
    ? 0
    : parseNonNegNumber(irrigatedSprinklerInput);
  const irrigatedDripHa = isIrrigationLockedZero
    ? 0
    : parseNonNegNumber(irrigatedDripInput);
  const irrigatedRaingunHa = isIrrigationLockedZero
    ? 0
    : parseNonNegNumber(irrigatedRaingunInput);
  const irrigatedSurfaceFloodHa = isIrrigationLockedZero
    ? 0
    : parseNonNegNumber(irrigatedSurfaceFloodInput);

  const totalIrrigatedAreaHa = Number(
    (
      irrigatedSprinklerHa +
      irrigatedDripHa +
      irrigatedRaingunHa +
      irrigatedSurfaceFloodHa
    ).toFixed(4)
  );

  // Source-Wise Rabi Irrigated Area numeric values (only enabled when source is checked)
  const isSourceEnabled = (label: string) =>
    !isIrrigationLockedZero && selectedSourceSet.has(label.toLowerCase());

  const sourceDugWellHa = isSourceEnabled('Dug well')
    ? parseNonNegNumber(sourceDugWellInput)
    : 0;
  const sourceTubewellHa = isSourceEnabled('Tubewell')
    ? parseNonNegNumber(sourceTubewellInput)
    : 0;
  const sourceRiverHa = isSourceEnabled('River') ? parseNonNegNumber(sourceRiverInput) : 0;
  const sourceFarmPondHa = isSourceEnabled('Farm Pond')
    ? parseNonNegNumber(sourceFarmPondInput)
    : 0;
  const sourceCheckDamHa = isSourceEnabled('Check Dam')
    ? parseNonNegNumber(sourceCheckDamInput)
    : 0;
  const sourceEarthenCheckDamHa = isSourceEnabled('Earthen Check Dam')
    ? parseNonNegNumber(sourceEarthenCheckDamInput)
    : 0;
  const sourceOtherStructureHa = isSourceEnabled('Other')
    ? parseNonNegNumber(sourceOtherStructureInput)
    : 0;

  const sourceWiseTotalIrrigatedAreaHa = Number(
    (
      sourceDugWellHa +
      sourceTubewellHa +
      sourceRiverHa +
      sourceFarmPondHa +
      sourceCheckDamHa +
      sourceEarthenCheckDamHa +
      sourceOtherStructureHa
    ).toFixed(4)
  );

  const showOtherSourceNameField =
    !isIrrigationLockedZero &&
    (selectedSourceSet.has('other') || sourceOtherStructureHa > 0);

  const irrigatedExceedsSown = totalIrrigatedAreaHa - totalAreaSownHa > 1e-4;
  const sourceWiseDiffHa = Number(
    (sourceWiseTotalIrrigatedAreaHa - totalIrrigatedAreaHa).toFixed(4)
  );
  const sourceWiseMismatch = Math.abs(sourceWiseDiffHa) > 1e-3;

  // Production & Financials
  const effectiveProductionQuintal = isSownAreaLockedToZero
    ? 0
    : parseNonNegNumber(totalProductionInput);
  const grossValue = parseNonNegNumber(grossValueInput);
  const costOfCultivation = parseNonNegNumber(costOfCultivationInput);
  const netIncome = Number((grossValue - costOfCultivation).toFixed(2));

  // Helper to zero out irrigation area inputs
  const clearAllIrrigationAreas = () => {
    setIrrigatedSprinklerInput('0');
    setIrrigatedDripInput('0');
    setIrrigatedRaingunInput('0');
    setIrrigatedSurfaceFloodInput('0');
    setSourceDugWellInput('0');
    setSourceTubewellInput('0');
    setSourceRiverInput('0');
    setSourceFarmPondInput('0');
    setSourceCheckDamInput('0');
    setSourceEarthenCheckDamInput('0');
    setSourceOtherStructureInput('0');
    setOtherIrrigationSourceName('');
    setIrrigationSupportedBy('');
  };

  // Auto-zero irrigation & production whenever Zero / Fallow / Rainfed / None lock activates
  useEffect(() => {
    if (isSownAreaLockedToZero) {
      setTotalProductionInput('0');
      clearAllIrrigationAreas();
    }
  }, [isSownAreaLockedToZero]);

  useEffect(() => {
    if (isRainfed) {
      setIrrigationSources([]);
      setIrrigationSourceDropdownOpen(false);
      clearAllIrrigationAreas();
    } else if (hasNoneSource) {
      clearAllIrrigationAreas();
    }
  }, [isRainfed, hasNoneSource]);

  // Apply a LandRecord to auto-fetch Ownership, Soil Type, Total Area
  const applyLandRecord = (lr: LandRecord | null) => {
    if (!lr) {
      setSelectedLandRecordId('');
      setKhasraNumber('');
      setLandOwnership('');
      setSoilType('');
      setTotalAreaInput('');
      return;
    }
    setSelectedLandRecordId(lr.id);
    setKhasraNumber(lr.khasraNumber || '');
    setLandOwnership(lr.ownershipType || '');
    setSoilType(Array.isArray(lr.soilTypes) ? lr.soilTypes.join(', ') : '');
    const area =
      parseNonNegNumber(lr.totalLandHoldingHa) > 0
        ? parseNonNegNumber(lr.totalLandHoldingHa)
        : parseNonNegNumber(lr.cultivableAreaHa);
    setTotalAreaInput(String(area));
  };

  const handleSelectBeneficiary = (b: Beneficiary) => {
    setUniqueId(b.uniqueId || '');
    setFarmerName(b.name || '');
    setGender((b.gender as 'Male' | 'Female' | 'Other' | '') || '');
    setFatherHusbandName(b.fatherHusbandName || '');
    setCategory(b.category || '');
    setAadhaarNo(b.aadhaarNo || '');
    setMobileNo(b.mobileNo || '');
    setFormError(null);

    const resolved = resolveGeo({
      organizationId: geoSelection.organizationId || b.organizationId || '',
      organizationName: geoSelection.organizationName || b.organizationName || '',
      projectId: geoSelection.projectId || b.projectId || '',
      projectName: geoSelection.projectName || b.projectName || '',
      stateName: geoSelection.stateName || b.stateName || '',
      districtName: geoSelection.districtName || b.districtName || '',
      tehsilName: geoSelection.tehsilName || b.tehsilName || '',
      blockName: geoSelection.blockName || b.blockName || '',
      clusterName: geoSelection.clusterName || b.clusterName || b.cluster || '',
      gramPanchayat: geoSelection.gramPanchayat || b.gramPanchayat || '',
      villageName: b.village || b.villageName || geoSelection.villageName || '',
    });
    setGeoSelection(resolved);

    const uidLower = (b.uniqueId || '').trim().toLowerCase();
    const nameLower = (b.name || '').trim().toLowerCase();
    const matches = landRecords.filter((lr) => {
      if (uidLower && String(lr.uniqueId ?? '').trim().toLowerCase() === uidLower) {
        return true;
      }
      return (
        !uidLower &&
        Boolean(nameLower) &&
        String(lr.farmerName ?? '').trim().toLowerCase() === nameLower
      );
    });

    if (matches.length === 1) {
      applyLandRecord(matches[0]);
    } else {
      applyLandRecord(null);
    }
  };

  const handleClearBeneficiary = () => {
    setUniqueId('');
    setFarmerName('');
    setGender('');
    setFatherHusbandName('');
    setCategory('');
    setAadhaarNo('');
    setMobileNo('');
    applyLandRecord(null);
  };

  // Coupled rule handlers for Total Area Sown <-> Number of Crops Sown <-> Crop Name
  const handleTotalAreaSownChange = (rawVal: string) => {
    setFormError(null);
    if (isSownAreaLockedToZero) {
      setTotalAreaSownInput('0');
      return;
    }
    setTotalAreaSownInput(rawVal);
    const trimmed = rawVal.trim();
    if (trimmed !== '' && parseNonNegNumber(trimmed) === 0) {
      setNumberOfCropsInput('0');
      setCropEntries([]);
      setTotalProductionInput('0');
      clearAllIrrigationAreas();
    }
  };

  const handleNumberOfCropsChange = (rawVal: string) => {
    setFormError(null);
    const cleaned = rawVal.replace(/[^\d]/g, '');
    if (!cleaned) {
      setNumberOfCropsInput('');
      setCropEntries([]);
      return;
    }
    const count = Math.min(20, Math.max(0, parseInt(cleaned, 10)));
    setNumberOfCropsInput(String(count));

    if (count === 0) {
      setTotalAreaSownInput('0');
      setCropEntries([]);
      setTotalProductionInput('0');
      clearAllIrrigationAreas();
      return;
    }

    if (totalAreaSownInput.trim() !== '' && parseNonNegNumber(totalAreaSownInput) === 0) {
      setNumberOfCropsInput('1');
      setCropEntries([{ cropName: 'Fallow', areaInput: '0' }]);
      setTotalProductionInput('0');
      clearAllIrrigationAreas();
      return;
    }

    setCropEntries((prev) => {
      const next: RabiCropEntryDraft[] = [];
      for (let i = 0; i < count; i++) {
        const existing = prev[i];
        if (existing && existing.cropName !== 'Fallow') {
          next.push(existing);
        } else {
          next.push({ cropName: '', areaInput: '' });
        }
      }
      return next;
    });
  };

  const handleCropEntryChange = (
    index: number,
    field: 'cropName' | 'otherCropName' | 'areaInput',
    value: string
  ) => {
    setFormError(null);
    if (field === 'cropName' && value === 'Fallow') {
      setTotalAreaSownInput('0');
      setNumberOfCropsInput('1');
      setCropEntries([{ cropName: 'Fallow', areaInput: '0' }]);
      setTotalProductionInput('0');
      clearAllIrrigationAreas();
      return;
    }

    if (field === 'cropName' && value.trim() !== '') {
      const normalizedNext = value.trim().toLowerCase();
      const duplicateExists = cropEntries.some(
        (entry, idx) =>
          idx !== index && entry.cropName.trim().toLowerCase() === normalizedNext
      );
      if (duplicateExists) {
        const msg = `"${value}" is already selected. The same crop cannot be selected twice.`;
        setFormError(msg);
        showToast('error', msg);
        return;
      }
    }

    setCropEntries((prev) => {
      const next = [...prev];
      const current = next[index] || { cropName: '', areaInput: '' };
      if (field === 'cropName') {
        next[index] =
          value === 'Other'
            ? {
                cropName: 'Other',
                otherCropName: current.otherCropName || '',
                areaInput: current.areaInput || '',
              }
            : {
                cropName: value,
                areaInput: value ? current.areaInput || '' : '',
              };
      } else if (field === 'otherCropName') {
        next[index] = { ...current, otherCropName: value };
      } else {
        next[index] = { ...current, areaInput: value };
      }
      return next;
    });
  };

  const handleCropAreaByNameChange = (cropName: string, areaValue: string) => {
    setFormError(null);
    setCropEntries((prev) =>
      prev.map((entry) =>
        entry.cropName === cropName ? { ...entry, areaInput: areaValue } : entry
      )
    );
  };

  const handleUnlockFromZeroOrFallow = () => {
    setNumberOfCropsInput('1');
    setCropEntries([{ cropName: '', areaInput: '' }]);
    setTotalAreaSownInput('');
    setTotalProductionInput('');
    setFormError(null);
  };

  const selectedCropNames = useMemo(
    () => cropEntries.map((c) => c.cropName.trim()).filter(Boolean),
    [cropEntries]
  );

  const filteredCropDropdownOptions = useMemo(() => {
    const q = cropSearchQuery.trim().toLowerCase();
    const base =
      totalAreaSownInput.trim() !== '' && parseNonNegNumber(totalAreaSownInput) === 0
        ? (['Fallow'] as readonly string[])
        : (RABI_SURVEY_CROP_OPTIONS as readonly string[]);
    if (!q) return base;
    return base.filter((c) => c.toLowerCase().includes(q));
  }, [cropSearchQuery, totalAreaSownInput]);

  const handleToggleCropFromDropdown = (crop: string) => {
    setFormError(null);

    if (crop === 'Fallow') {
      if (hasFallowCropSelected) {
        setCropEntries([]);
        setNumberOfCropsInput('0');
        setTotalAreaSownInput('0');
        setTotalProductionInput('0');
        clearAllIrrigationAreas();
      } else {
        setTotalAreaSownInput('0');
        setNumberOfCropsInput('1');
        setCropEntries([{ cropName: 'Fallow', areaInput: '0' }]);
        setTotalProductionInput('0');
        clearAllIrrigationAreas();
        setCropDropdownOpen(false);
      }
      return;
    }

    if (totalAreaSownInput.trim() !== '' && parseNonNegNumber(totalAreaSownInput) === 0) {
      return;
    }

    const existingIdx = cropEntries.findIndex(
      (e) => e.cropName.trim().toLowerCase() === crop.trim().toLowerCase()
    );

    // If already selected, toggle it off (never allow duplicate selection)
    if (existingIdx !== -1) {
      setCropEntries((prev) => {
        const next = prev.map((e, i) =>
          i === existingIdx ? { cropName: '', areaInput: '' } : e
        );
        const targetCount = parsedNumCrops ?? 0;
        if (targetCount <= 0) {
          return next.filter((e) => e.cropName.trim() !== '');
        }
        const filled = next.filter((e) => e.cropName.trim() !== '');
        while (filled.length < targetCount) filled.push({ cropName: '', areaInput: '' });
        return filled.slice(0, targetCount);
      });
      return;
    }

    const newEntry: RabiCropEntryDraft =
      crop === 'Other'
        ? { cropName: 'Other', otherCropName: '', areaInput: '' }
        : { cropName: crop, areaInput: '' };

    if (parsedNumCrops === null) {
      const filled = cropEntries.filter(
        (e) => e.cropName.trim() !== '' && e.cropName !== 'Fallow'
      );
      const nextEntries: RabiCropEntryDraft[] = [...filled, newEntry];
      setCropEntries(nextEntries);
      setNumberOfCropsInput(String(nextEntries.length));
      return;
    }

    if (parsedNumCrops === 1) {
      setCropEntries([newEntry]);
      return;
    }

    if (parsedNumCrops >= 2) {
      const filled = cropEntries.filter(
        (e) => e.cropName.trim() !== '' && e.cropName !== 'Fallow'
      );
      if (filled.length >= parsedNumCrops) {
        return;
      }
      const nextFilled: RabiCropEntryDraft[] = [...filled, newEntry];
      const padded = [...nextFilled];
      while (padded.length < parsedNumCrops) padded.push({ cropName: '', areaInput: '' });
      setCropEntries(padded);
    }
  };

  // Area in Other Use multiselect toggle
  const toggleOtherUseOption = (opt: string) => {
    setFormError(null);
    if (otherUseTypes.includes(opt)) {
      setOtherUseTypes((prev) => prev.filter((item) => item !== opt));
      setOtherUseAreaInputs((prev) => {
        const copy = { ...prev };
        delete copy[opt];
        return copy;
      });
    } else {
      setOtherUseTypes((prev) => [...prev, opt]);
      setOtherUseAreaInputs((prev) => ({
        ...prev,
        [opt]: prev[opt] ?? '',
      }));
    }
  };

  const handleOtherUseAreaInput = (opt: string, value: string) => {
    setFormError(null);
    setOtherUseAreaInputs((prev) => ({
      ...prev,
      [opt]: value,
    }));
  };

  // Source of Irrigation multiselect toggle
  const toggleIrrigationSource = (src: string) => {
    setFormError(null);
    if (src === 'None') {
      if (hasNoneSource) {
        setIrrigationSources([]);
      } else {
        setIrrigationSources(['None']);
        clearAllIrrigationAreas();
        setIrrigationSourceDropdownOpen(false);
      }
      return;
    }

    setIrrigationSources((prev) => {
      const withoutNone = prev.filter((item) => item.toLowerCase() !== 'none');
      if (withoutNone.includes(src)) {
        // Clear the corresponding source area input when deselected
        if (src === 'Dug well') setSourceDugWellInput('0');
        if (src === 'Tubewell') setSourceTubewellInput('0');
        if (src === 'River') setSourceRiverInput('0');
        if (src === 'Farm Pond') setSourceFarmPondInput('0');
        if (src === 'Check Dam') setSourceCheckDamInput('0');
        if (src === 'Earthen Check Dam') setSourceEarthenCheckDamInput('0');
        if (src === 'Other') {
          setSourceOtherStructureInput('0');
          setOtherIrrigationSourceName('');
        }
        return withoutNone.filter((item) => item !== src);
      }
      return [...withoutNone, src];
    });
  };

  const handleIrrigationSystemChange = (nextSystem: RabiIrrigationSystem) => {
    setFormError(null);
    setIrrigationSystem(nextSystem);
    if (nextSystem === 'Unirrigated (Rainfed)') {
      setIrrigationSources([]);
      clearAllIrrigationAreas();
    } else {
      // Clear forced '0' placeholders when switching to irrigated mode
      if (irrigatedSprinklerInput === '0') setIrrigatedSprinklerInput('');
      if (irrigatedDripInput === '0') setIrrigatedDripInput('');
      if (irrigatedRaingunInput === '0') setIrrigatedRaingunInput('');
      if (irrigatedSurfaceFloodInput === '0') setIrrigatedSurfaceFloodInput('');
    }
  };

  const resetForm = (keepGeo = false) => {
    setEditingId(null);
    if (!keepGeo) {
      setGeoSelection(EMPTY_PROJECT_GEO);
    }
    setUniqueId('');
    setFarmerName('');
    setGender('');
    setFatherHusbandName('');
    setCategory('');
    setAadhaarNo('');
    setMobileNo('');
    setSurveyYear(getDefaultSurveyYear());
    setSelectedLandRecordId('');
    setKhasraNumber('');
    setLandOwnership('');
    setSoilType('');
    setTotalAreaInput('');
    setTotalAreaSownInput('');
    setOtherUseTypes([]);
    setOtherUseAreaInputs({});
    setNumberOfCropsInput('');
    setCropEntries([]);
    setCropDropdownOpen(false);
    setCropSearchQuery('');
    setIrrigationSystem('');
    setIrrigationSources([]);
    setIrrigationSourceDropdownOpen(false);
    setOtherIrrigationSourceName('');
    setIrrigatedSprinklerInput('');
    setIrrigatedDripInput('');
    setIrrigatedRaingunInput('');
    setIrrigatedSurfaceFloodInput('');
    setSourceDugWellInput('');
    setSourceTubewellInput('');
    setSourceRiverInput('');
    setSourceFarmPondInput('');
    setSourceCheckDamInput('');
    setSourceEarthenCheckDamInput('');
    setSourceOtherStructureInput('');
    setIrrigationSupportedBy('');
    setTotalProductionInput('');
    setGrossValueInput('');
    setCostOfCultivationInput('');
    setFormError(null);
  };

  const loadRecordForEdit = (rec: RabiCropSurveyRecord) => {
    setEditingId(rec.id);
    setGeoSelection(
      resolveGeo({
        organizationId: rec.organizationId || '',
        organizationName: rec.organizationName || '',
        projectId: rec.projectId || '',
        projectName: rec.projectName || '',
        stateName: rec.stateName || '',
        districtName: rec.districtName || '',
        tehsilName: rec.tehsilName || '',
        blockName: rec.blockName || '',
        clusterName: rec.cluster || rec.clusterName || '',
        gramPanchayat: rec.gramPanchayat || '',
        villageName: rec.village || rec.villageName || '',
      })
    );
    setUniqueId(rec.uniqueId || '');
    setFarmerName(rec.farmerName || '');
    setGender((rec.gender as 'Male' | 'Female' | 'Other' | '') || '');
    setFatherHusbandName(rec.fatherHusbandName || '');
    setCategory(rec.category || '');
    setAadhaarNo(rec.aadhaarNo || '');
    setMobileNo(rec.mobileNo || '');
    setSurveyYear(formatYearFY(rec.surveyYear, rec.entryDate) || getDefaultSurveyYear());

    const matchingLr =
      (rec.landRecordId && landRecords.find((lr) => lr.id === rec.landRecordId)) ||
      landRecords.find(
        (lr) =>
          String(lr.uniqueId ?? '').trim().toLowerCase() ===
            String(rec.uniqueId ?? '').trim().toLowerCase() &&
          String(lr.khasraNumber ?? '').trim().toLowerCase() ===
            String(rec.khasraNumber ?? '').trim().toLowerCase()
      ) ||
      null;

    setSelectedLandRecordId(matchingLr ? matchingLr.id : '');
    setKhasraNumber(rec.khasraNumber || '');
    setLandOwnership(rec.landOwnership || '');
    setSoilType(rec.soilType || '');
    setTotalAreaInput(String(rec.totalAreaHa ?? ''));
    setTotalAreaSownInput(String(rec.totalAreaSownHa ?? 0));

    const savedOtherUses = Array.isArray(rec.otherUseTypes) ? rec.otherUseTypes : [];
    setOtherUseTypes(savedOtherUses);
    const savedBreakdown = rec.otherUseAreaBreakdown || {};
    const breakdownStrings: Record<string, string> = {};
    for (const key of savedOtherUses) {
      breakdownStrings[key] =
        savedBreakdown[key] !== undefined && savedBreakdown[key] !== null
          ? String(savedBreakdown[key])
          : '';
    }
    setOtherUseAreaInputs(breakdownStrings);

    const savedEntries = Array.isArray(rec.cropEntries) ? rec.cropEntries : [];
    const savedCount =
      typeof rec.numberOfCropsSown === 'number'
        ? rec.numberOfCropsSown
        : savedEntries.length;
    setNumberOfCropsInput(String(savedCount));
    setCropEntries(
      savedEntries.map((entry) => ({
        cropName: entry.cropName || '',
        otherCropName: entry.otherCropName || '',
        areaInput:
          entry.cropName?.toLowerCase() === 'fallow'
            ? '0'
            : typeof entry.areaHa === 'number' && entry.areaHa > 0
              ? String(entry.areaHa)
              : '',
      }))
    );

    setIrrigationSystem((rec.irrigationSystem as RabiIrrigationSystem) || '');
    setIrrigationSources(Array.isArray(rec.irrigationSources) ? rec.irrigationSources : []);
    setOtherIrrigationSourceName(rec.otherIrrigationSourceName || '');

    setIrrigatedSprinklerInput(rec.irrigatedSprinklerHa ? String(rec.irrigatedSprinklerHa) : '');
    setIrrigatedDripInput(rec.irrigatedDripHa ? String(rec.irrigatedDripHa) : '');
    setIrrigatedRaingunInput(rec.irrigatedRaingunHa ? String(rec.irrigatedRaingunHa) : '');
    setIrrigatedSurfaceFloodInput(
      rec.irrigatedSurfaceFloodHa ? String(rec.irrigatedSurfaceFloodHa) : ''
    );

    setSourceDugWellInput(rec.sourceDugWellHa ? String(rec.sourceDugWellHa) : '');
    setSourceTubewellInput(rec.sourceTubewellHa ? String(rec.sourceTubewellHa) : '');
    setSourceRiverInput(rec.sourceRiverHa ? String(rec.sourceRiverHa) : '');
    setSourceFarmPondInput(rec.sourceFarmPondHa ? String(rec.sourceFarmPondHa) : '');
    setSourceCheckDamInput(rec.sourceCheckDamHa ? String(rec.sourceCheckDamHa) : '');
    setSourceEarthenCheckDamInput(
      rec.sourceEarthenCheckDamHa ? String(rec.sourceEarthenCheckDamHa) : ''
    );
    setSourceOtherStructureInput(
      rec.sourceOtherStructureHa ? String(rec.sourceOtherStructureHa) : ''
    );
    setIrrigationSupportedBy(rec.irrigationSupportedBy || '');

    setTotalProductionInput(String(rec.totalProductionQuintal ?? ''));
    setGrossValueInput(String(rec.grossValueOfProduce ?? ''));
    setCostOfCultivationInput(String(rec.costOfCultivation ?? ''));
    setFormError(null);
    onShowEntryForm?.();
  };

  useEffect(() => {
    if (externalEditRecord) {
      loadRecordForEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    // 1. Compulsory Organizations, Projects & Geographic Hierarchy (all 9 levels)
    const missingGeoFields: string[] = [];
    if (!geoSelection.organizationId?.trim() && !geoSelection.organizationName?.trim()) {
      missingGeoFields.push('Organization');
    }
    if (!geoSelection.projectId?.trim() && !geoSelection.projectName?.trim()) {
      missingGeoFields.push('Project Name');
    }
    if (!geoSelection.stateName?.trim()) missingGeoFields.push('State');
    if (!geoSelection.districtName?.trim()) missingGeoFields.push('District');
    if (!geoSelection.tehsilName?.trim()) missingGeoFields.push('Tehsil');
    if (!geoSelection.blockName?.trim()) missingGeoFields.push('Block');
    if (!geoSelection.clusterName?.trim()) missingGeoFields.push('Cluster');
    if (!geoSelection.gramPanchayat?.trim()) missingGeoFields.push('Gram Panchayat');
    const cleanVillage = geoSelection.villageName.trim();
    if (!cleanVillage) missingGeoFields.push('Village');
    if (missingGeoFields.length > 0) {
      setFormError(
        `Please select all required Organizations, Projects & Geographic Hierarchy fields: ${missingGeoFields.join(', ')}.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // 2. Beneficiary & Khasra validation
    if (!uniqueId.trim() || !farmerName.trim()) {
      setFormError('Please select a Beneficiary / Farmer from the Beneficiary Master list.');
      return;
    }
    if (!surveyYear.trim()) {
      setFormError('Please select the Crop & Area Survey Year.');
      return;
    }
    if (!khasraNumber.trim()) {
      setFormError('Please select or enter the Khasra / Survey Number.');
      return;
    }
    if (totalAreaHa <= 0) {
      setFormError('Total Area (ha) must be greater than 0.');
      return;
    }
    if (sownExceedsTotal) {
      setFormError(
        `Total Area Sown (${formatArea(totalAreaSownHa)} ha) cannot exceed Total Area (${formatArea(totalAreaHa)} ha).`
      );
      return;
    }
    if (combinedExceedsTotal) {
      setFormError(
        `Total Area Sown (${formatArea(totalAreaSownHa)} ha) + Total Area in Other Use (${formatArea(totalAreaInOtherUseHa)} ha) cannot exceed Total Area (${formatArea(totalAreaHa)} ha).`
      );
      return;
    }

    // Other-use breakdown validation
    for (const opt of otherUseTypes) {
      const valStr = String(otherUseAreaInputs[opt] ?? '').trim();
      if (!valStr || Number(valStr) <= 0) {
        setFormError(`Please enter area (ha) > 0 for selected Other Use option: ${opt}.`);
        return;
      }
    }

    // Crop rules validation (including no duplicates & per-crop area validation)
    const effectiveNumCrops = parsedNumCrops ?? 0;
    if (totalAreaSownHa > 0) {
      if (effectiveNumCrops < 1) {
        setFormError(
          'Number of Crops Sown must be at least 1 when Total Area Sown is greater than 0 ha.'
        );
        return;
      }
      if (cropEntries.length < effectiveNumCrops) {
        setFormError(`Please select all ${effectiveNumCrops} Crop Name(s).`);
        return;
      }
      const seenCropKeys = new Set<string>();
      for (let i = 0; i < effectiveNumCrops; i++) {
        const entry = cropEntries[i];
        if (!entry || !entry.cropName.trim()) {
          setFormError(`Please select Crop Name for Crop ${i + 1}.`);
          return;
        }
        if (entry.cropName === 'Fallow') {
          setFormError('Crop is set to Fallow, so Total Area Sown must be 0 ha.');
          return;
        }
        const normalizedKey = entry.cropName.trim().toLowerCase();
        if (seenCropKeys.has(normalizedKey)) {
          setFormError(
            `Duplicate crop "${entry.cropName}" detected. The same crop cannot be selected more than once.`
          );
          return;
        }
        seenCropKeys.add(normalizedKey);
        if (entry.cropName === 'Other' && !entry.otherCropName?.trim()) {
          setFormError(`Please specify the Other Crop Name for Crop ${i + 1}.`);
          return;
        }
        const cropAreaVal = parseNonNegNumber(entry.areaInput);
        if (!String(entry.areaInput ?? '').trim() || cropAreaVal <= 0) {
          const displayLabel =
            entry.cropName === 'Other' && entry.otherCropName?.trim()
              ? `Other (${entry.otherCropName.trim()})`
              : entry.cropName;
          setFormError(`Please enter Area (ha) > 0 for selected crop: ${displayLabel}.`);
          return;
        }
      }
      if (cropAreasExceedSown) {
        setFormError(
          `Sum of crop-wise areas (${formatArea(totalCropAllocatedAreaHa)} ha) cannot exceed Total Area Sown (${formatArea(totalAreaSownHa)} ha).`
        );
        return;
      }
    } else {
      const hasNonFallow = cropEntries.some(
        (c) => c.cropName.trim() !== '' && c.cropName.trim().toLowerCase() !== 'fallow'
      );
      if (hasNonFallow) {
        setFormError(
          'When Total Area Sown is 0 ha, Number of Crops Sown must be 0 or Crop Name must be Fallow.'
        );
        return;
      }
    }

    // Irrigation rules validation
    const resolvedIrrigationSystem: RabiIrrigationSystem =
      irrigationSystem || (isSownAreaLockedToZero ? 'Unirrigated (Rainfed)' : '');

    if (totalAreaSownHa > 0 && !resolvedIrrigationSystem) {
      setFormError('Please select Irrigation System / Arrangement.');
      return;
    }

    if (!isIrrigationLockedZero) {
      if (irrigationSources.length === 0) {
        setFormError(
          'Please select at least one Source of Irrigation (or select None / Unirrigated).'
        );
        return;
      }
      if (irrigatedExceedsSown) {
        setFormError(
          `Total Irrigated Area (${formatArea(totalIrrigatedAreaHa)} ha) cannot exceed Total Area Sown (${formatArea(totalAreaSownHa)} ha).`
        );
        return;
      }
      if (sourceWiseMismatch) {
        setFormError(
          `Source-Wise Rabi Irrigated Area (${formatArea(sourceWiseTotalIrrigatedAreaHa)} ha) must equal Total Irrigated Area by Irrigation Type (${formatArea(totalIrrigatedAreaHa)} ha).`
        );
        return;
      }
      if (showOtherSourceNameField && !otherIrrigationSourceName.trim()) {
        setFormError(
          'Please enter Other Source / Structure Name because "Other" irrigation source is selected.'
        );
        return;
      }
      if (!irrigationSupportedBy.trim()) {
        setFormError('Please select Source of Irrigation Supported By.');
        return;
      }
    }

    const finalEntries: RabiCropEntry[] =
      totalAreaSownHa === 0
        ? hasFallowCropSelected
          ? [{ cropName: 'Fallow', areaHa: 0 }]
          : []
        : cropEntries.slice(0, effectiveNumCrops).map((c) => {
            const areaHa = Number(parseNonNegNumber(c.areaInput).toFixed(4));
            return c.cropName === 'Other' && c.otherCropName?.trim()
              ? { cropName: 'Other', otherCropName: c.otherCropName.trim(), areaHa }
              : { cropName: c.cropName.trim(), areaHa };
          });

    const cropNamesSummary =
      finalEntries.length > 0
        ? finalEntries
            .map((c) => {
              const label =
                c.cropName === 'Other' && c.otherCropName
                  ? `Other (${c.otherCropName})`
                  : c.cropName;
              return c.areaHa && c.areaHa > 0
                ? `${label} (${c.areaHa.toFixed(2)} ha)`
                : label;
            })
            .join(', ')
        : 'Fallow';

    const payload: RabiCropSurveyRecord = {
      id: editingId || `rabi_survey_${generateId()}`,
      organizationId: geoSelection.organizationId || undefined,
      organizationName: geoSelection.organizationName || undefined,
      projectId: geoSelection.projectId || undefined,
      projectName: geoSelection.projectName || undefined,
      stateName: geoSelection.stateName || undefined,
      districtName: geoSelection.districtName || undefined,
      tehsilName: geoSelection.tehsilName || undefined,
      blockName: geoSelection.blockName || undefined,
      clusterName: geoSelection.clusterName || undefined,
      villageName: cleanVillage,
      entryDate: new Date().toISOString().slice(0, 10),
      village: cleanVillage,
      gramPanchayat: geoSelection.gramPanchayat || '',
      cluster: geoSelection.clusterName || '',
      uniqueId: uniqueId.trim(),
      farmerName: farmerName.trim(),
      gender,
      fatherHusbandName: fatherHusbandName.trim(),
      category: category.trim(),
      aadhaarNo: aadhaarNo.trim(),
      mobileNo: mobileNo.trim(),
      surveySeason: 'Rabi',
      surveyYear: formatYearFY(surveyYear) || surveyYear.trim(),
      landRecordId: selectedLandRecordId || '',
      landOwnership: landOwnership.trim(),
      khasraNumber: khasraNumber.trim(),
      soilType: soilType.trim(),
      totalAreaHa: Number(totalAreaHa.toFixed(4)),
      totalAreaSownHa: Number(totalAreaSownHa.toFixed(4)),
      otherUseTypes: [...otherUseTypes],
      otherUseAreaBreakdown,
      totalAreaInOtherUseHa,
      fallowAreaHa,
      numberOfCropsSown:
        totalAreaSownHa === 0 && !hasFallowCropSelected ? 0 : effectiveNumCrops,
      cropEntries: finalEntries,
      cropNamesSummary,
      irrigationSystem: resolvedIrrigationSystem,
      irrigationSources: hideSourceOfIrrigation ? [] : [...irrigationSources],
      otherIrrigationSourceName: showOtherSourceNameField
        ? otherIrrigationSourceName.trim()
        : '',
      irrigatedSprinklerHa: Number(irrigatedSprinklerHa.toFixed(4)),
      irrigatedDripHa: Number(irrigatedDripHa.toFixed(4)),
      irrigatedRaingunHa: Number(irrigatedRaingunHa.toFixed(4)),
      irrigatedSurfaceFloodHa: Number(irrigatedSurfaceFloodHa.toFixed(4)),
      totalIrrigatedAreaHa,
      sourceDugWellHa: Number(sourceDugWellHa.toFixed(4)),
      sourceTubewellHa: Number(sourceTubewellHa.toFixed(4)),
      sourceRiverHa: Number(sourceRiverHa.toFixed(4)),
      sourceFarmPondHa: Number(sourceFarmPondHa.toFixed(4)),
      sourceCheckDamHa: Number(sourceCheckDamHa.toFixed(4)),
      sourceEarthenCheckDamHa: Number(sourceEarthenCheckDamHa.toFixed(4)),
      sourceOtherStructureHa: Number(sourceOtherStructureHa.toFixed(4)),
      sourceWiseTotalIrrigatedAreaHa,
      irrigationSupportedBy: hideIrrigationSupportedBy ? '' : irrigationSupportedBy.trim(),
      totalProductionQuintal: Number(effectiveProductionQuintal.toFixed(3)),
      grossValueOfProduce: Number(grossValue.toFixed(2)),
      costOfCultivation: Number(costOfCultivation.toFixed(2)),
      netIncome,
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    setFormError(null);
    try {
      if (editingId) {
        await onUpdate(payload);
        showToast(
          'success',
          `Updated Rabi Crop & Area Survey for ${payload.farmerName} (Khasra ${payload.khasraNumber}).`
        );
        resetForm(true);
      } else {
        await onAdd(payload);
        showToast(
          'success',
          `Saved Rabi Crop & Area Survey for ${payload.farmerName} (Khasra ${payload.khasraNumber}).`
        );
        resetForm(true);
      }
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save Rabi Crop & Area Survey record.');
    } finally {
      setSubmitting(false);
    }
  };

  // Summary table filtering
  const savedYears = useMemo(() => {
    const set = new Set<string>();
    rabiCropSurveys.forEach((r) => {
      const y = formatYearFY(r.surveyYear, r.entryDate);
      if (y) set.add(y);
    });
    return Array.from(set).sort();
  }, [rabiCropSurveys]);

  const savedVillages = useMemo(() => {
    const set = new Set<string>();
    rabiCropSurveys.forEach((r) => {
      if (r.village) set.add(r.village);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rabiCropSurveys]);

  const familyByUniqueIdMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of beneficiaries) {
      const uidKey = String(b.uniqueId || '').trim().toLowerCase();
      if (!uidKey) continue;
      const fam = resolveBeneficiaryFamilyUniqueId(b);
      if (fam) map.set(uidKey, fam);
    }
    return map;
  }, [beneficiaries]);

  const getRecordFamilyId = (rec: RabiCropSurveyRecord): string => {
    const uidKey = String(rec.uniqueId || '').trim().toLowerCase();
    if (!uidKey) return '';
    return familyByUniqueIdMap.get(uidKey) || resolveBeneficiaryFamilyUniqueId({ uniqueId: rec.uniqueId });
  };

  const savedFamilies = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rabiCropSurveys) {
      const fam = getRecordFamilyId(r);
      if (fam) counts.set(fam, (counts.get(fam) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([familyUniqueId, count]) => ({ familyUniqueId, count }))
      .sort((a, b) => a.familyUniqueId.localeCompare(b.familyUniqueId));
  }, [rabiCropSurveys, familyByUniqueIdMap]);

  const filteredRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return rabiCropSurveys.filter((rec) => {
      if (tableYearFilter && formatYearFY(rec.surveyYear, rec.entryDate) !== tableYearFilter) {
        return false;
      }
      if (tableVillageFilter && rec.village !== tableVillageFilter) {
        return false;
      }
      const famId = getRecordFamilyId(rec);
      if (tableFamilyFilter && famId !== tableFamilyFilter) {
        return false;
      }
      if (!q) return true;
      return [
        rec.uniqueId,
        famId,
        rec.farmerName,
        rec.fatherHusbandName,
        rec.category,
        rec.mobileNo,
        rec.khasraNumber,
        rec.landOwnership,
        rec.soilType,
        rec.cropNamesSummary,
        rec.irrigationSystem,
        (rec.irrigationSources || []).join(' '),
        rec.otherIrrigationSourceName,
        rec.irrigationSupportedBy,
        rec.village,
        rec.cluster,
        rec.blockName,
        rec.projectName,
        rec.surveyYear,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rabiCropSurveys, tableSearch, tableYearFilter, tableVillageFilter, tableFamilyFilter, familyByUniqueIdMap]);

  const handleExportTableCSV = () => {
    const rows = filteredRecords.map((rec) => ({
      'Organization': rec.organizationName || '',
      'Project': rec.projectName || '',
      'State': rec.stateName || '',
      'District': rec.districtName || '',
      'Tehsil': rec.tehsilName || '',
      'Block': rec.blockName || '',
      'Cluster': rec.cluster || rec.clusterName || '',
      'Gram Panchayat': rec.gramPanchayat || '',
      'Village': rec.village || '',
      'Family Unique ID': getRecordFamilyId(rec),
      'Unique ID': rec.uniqueId || '',
      'Beneficiary / Farmer Name': rec.farmerName || '',
      'Gender': rec.gender || '',
      'Father / Husband Name': rec.fatherHusbandName || '',
      'Category': rec.category || '',
      'Aadhaar Number': rec.aadhaarNo || '',
      'Mobile Number': rec.mobileNo || '',
      'Survey Season': rec.surveySeason || 'Rabi',
      'Survey Year': formatYearFY(rec.surveyYear, rec.entryDate),
      'Land Ownership': rec.landOwnership || '',
      'Khasra / Survey Number': rec.khasraNumber || '',
      'Soil Type': rec.soilType || '',
      'Total Area (ha)': Number(rec.totalAreaHa ?? 0).toFixed(2),
      'Total Area Sown (ha)': Number(rec.totalAreaSownHa ?? 0).toFixed(2),
      'Area in Other Use': (rec.otherUseTypes || []).join('; '),
      'Other Use Breakdown (ha)': Object.entries(rec.otherUseAreaBreakdown || {})
        .map(([k, v]) => `${k}: ${Number(v).toFixed(2)}`)
        .join('; '),
      'Total Area in Other Use (ha)': Number(rec.totalAreaInOtherUseHa ?? 0).toFixed(2),
      'Fallow Area (ha)': Number(rec.fallowAreaHa ?? 0).toFixed(2),
      'Number of Crops Sown': rec.numberOfCropsSown ?? 0,
      'Crop Name(s)': rec.cropNamesSummary || 'Fallow',
      'Crop-Wise Area (ha)': (rec.cropEntries || [])
        .map((c) => {
          const label =
            c.cropName === 'Other' && c.otherCropName
              ? `Other (${c.otherCropName})`
              : c.cropName;
          return `${label}: ${Number(c.areaHa ?? 0).toFixed(2)} ha`;
        })
        .join('; '),
      'Irrigation System / Arrangement': rec.irrigationSystem || '',
      'Source of Irrigation': (rec.irrigationSources || []).join('; '),
      'Other Source / Structure Name': rec.otherIrrigationSourceName || '',
      'Irrigated Area by Sprinkler / Nozzle (ha)': Number(rec.irrigatedSprinklerHa ?? 0).toFixed(2),
      'Irrigated Area by Drip (ha)': Number(rec.irrigatedDripHa ?? 0).toFixed(2),
      'Irrigated Area by Raingun (ha)': Number(rec.irrigatedRaingunHa ?? 0).toFixed(2),
      'Irrigated Area by Surface / Flood (ha)': Number(rec.irrigatedSurfaceFloodHa ?? 0).toFixed(2),
      'Total Irrigated Area (ha)': Number(rec.totalIrrigatedAreaHa ?? 0).toFixed(2),
      'Source: Dug well (ha)': Number(rec.sourceDugWellHa ?? 0).toFixed(2),
      'Source: Tubewell (ha)': Number(rec.sourceTubewellHa ?? 0).toFixed(2),
      'Source: River (ha)': Number(rec.sourceRiverHa ?? 0).toFixed(2),
      'Source: Farm Pond (ha)': Number(rec.sourceFarmPondHa ?? 0).toFixed(2),
      'Source: Check Dam (ha)': Number(rec.sourceCheckDamHa ?? 0).toFixed(2),
      'Source: Earthen Check Dam (ha)': Number(rec.sourceEarthenCheckDamHa ?? 0).toFixed(2),
      'Source: Other Structure Area (ha)': Number(rec.sourceOtherStructureHa ?? 0).toFixed(2),
      'Source-Wise Rabi Irrigated Area (ha)': Number(
        rec.sourceWiseTotalIrrigatedAreaHa ?? 0
      ).toFixed(2),
      'Source of Irrigation Supported By': rec.irrigationSupportedBy || 'N/A',
      'Total Production (Quintal)': Number(rec.totalProductionQuintal ?? 0).toFixed(2),
      'Gross Value of Produce (INR)': Number(rec.grossValueOfProduce ?? 0).toFixed(2),
      'Cost of Cultivation (INR)': Number(rec.costOfCultivation ?? 0).toFixed(2),
      'Net Income (INR)': Number(rec.netIncome ?? 0).toFixed(2),
      'Entry Date': rec.entryDate || '',
    }));
    onExportCSV(rows, 'Rabi_Crop_Area_Survey');
  };

  const canModifyRow = (rec: RabiCropSurveyRecord) =>
    Boolean(profile && canEditRecordForProfile(profile, rec, 'rabiCropSurvey'));

  const sourceAreaRows = [
    {
      label: 'Dug well',
      value: sourceDugWellInput,
      onChange: setSourceDugWellInput,
    },
    {
      label: 'Tubewell',
      value: sourceTubewellInput,
      onChange: setSourceTubewellInput,
    },
    {
      label: 'River',
      value: sourceRiverInput,
      onChange: setSourceRiverInput,
    },
    {
      label: 'Farm Pond',
      value: sourceFarmPondInput,
      onChange: setSourceFarmPondInput,
    },
    {
      label: 'Check Dam',
      value: sourceCheckDamInput,
      onChange: setSourceCheckDamInput,
    },
    {
      label: 'Earthen Check Dam',
      value: sourceEarthenCheckDamInput,
      onChange: setSourceEarthenCheckDamInput,
    },
    {
      label: 'Other',
      displayLabel: 'Other Structure Area (ha)',
      value: sourceOtherStructureInput,
      onChange: setSourceOtherStructureInput,
    },
  ] as const;

  return (
    <div className="space-y-6">
      {hideEntryForm && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-800">
            <ClipboardList className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>Rabi Crop &amp; Area Survey</strong> entry form is currently hidden.
            </span>
          </div>
          {onShowEntryForm && canEdit && (
            <button
              type="button"
              onClick={onShowEntryForm}
              className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition"
            >
              Show Entry Form
            </button>
          )}
        </div>
      )}

      {!hideEntryForm && (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Header Card */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center shrink-0">
                  <Sprout className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Rabi Crop &amp; Area Survey
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Surveys · Auto-linked with Beneficiary Master, Land Records Khasra &amp; Irrigation Reconciliation
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => resetForm(false)}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-medium inline-flex items-center gap-1.5 transition"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => resetForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Form
                </button>
              </div>
            </div>

            {formError && (
              <div className="px-6 pt-4">
                <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs font-medium flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{formError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormError(null)}
                    className="text-rose-500 hover:text-rose-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="p-6 space-y-6">
              {/* Section 1: Organizations, Projects & Geographic Hierarchy (Compulsory) */}
              <section className="space-y-3">
                <div className="pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    1. Organizations, Projects &amp; Geographic Hierarchy{' '}
                    <span className="text-rose-600">* (Compulsory)</span>
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Organization, Project, State, District, Tehsil, Block, Cluster, Gram Panchayat &amp; Village are mandatory
                  </span>
                </div>
                <ProjectGeoLinkSelector
                  value={geoSelection}
                  onChange={(next) => {
                    setGeoSelection(next);
                    setFormError(null);
                  }}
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
              </section>

              {/* Section 2: Beneficiary / Farmer Details (Auto-fetch) */}
              <section className="space-y-3">
                <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    2. Beneficiary / Farmer Details
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Auto-fetched from Beneficiary Master
                  </span>
                </div>

                <BeneficiarySearchSelect
                  beneficiaries={beneficiaries}
                  onSelect={handleSelectBeneficiary}
                  selectedUniqueId={uniqueId}
                  selectedName={farmerName}
                  onClear={handleClearBeneficiary}
                  geoFilter={{
                    organizationId: geoSelection.organizationId || undefined,
                    projectId: geoSelection.projectId || undefined,
                    stateName: geoSelection.stateName || undefined,
                    districtName: geoSelection.districtName || undefined,
                    tehsilName: geoSelection.tehsilName || undefined,
                    blockName: geoSelection.blockName || undefined,
                    clusterName: geoSelection.clusterName || undefined,
                    gramPanchayat: geoSelection.gramPanchayat || undefined,
                    villageName: geoSelection.villageName || undefined,
                  }}
                  label="Select Beneficiary / Farmer (Family Unique ID, Unique ID & Name)"
                  required
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Family Unique ID (Auto-fetch)
                    </label>
                    <input
                      type="text"
                      value={
                        uniqueId
                          ? familyByUniqueIdMap.get(uniqueId.trim().toLowerCase()) ||
                            resolveBeneficiaryFamilyUniqueId({ uniqueId })
                          : ''
                      }
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm font-mono font-semibold rounded-lg border border-slate-200 bg-slate-50 text-indigo-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Unique ID <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={uniqueId}
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 bg-slate-50 text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Beneficiary / Farmer Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={farmerName}
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Gender (Auto-fetch)
                    </label>
                    <input
                      type="text"
                      value={gender}
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Father / Husband Name (Auto-fetch)
                    </label>
                    <input
                      type="text"
                      value={fatherHusbandName}
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Category (Auto-fetch)
                    </label>
                    <input
                      type="text"
                      value={category}
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Aadhaar Number (Auto-fetch)
                    </label>
                    <input
                      type="text"
                      value={aadhaarNo}
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Mobile Number (Auto-fetch)
                    </label>
                    <input
                      type="text"
                      value={mobileNo}
                      readOnly
                      placeholder="Auto-fetched"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
                    />
                  </div>
                </div>
              </section>

              {/* Section 3: Survey Period & Land / Khasra Details */}
              <section className="space-y-3">
                <div className="pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    3. Survey Period &amp; Land / Khasra Details
                  </h4>
                  {uniqueId && (
                    <span className="text-[11px] text-slate-500">
                      {beneficiaryLandRecords.length > 0
                        ? `${beneficiaryLandRecords.length} saved Khasra record${beneficiaryLandRecords.length === 1 ? '' : 's'} linked`
                        : 'No saved Khasra found in Land Records — manual entry enabled'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Season (Fixed Rabi) */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Crop &amp; Area Survey Season
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value="Rabi"
                        readOnly
                        className="w-full px-3 py-2 pr-9 text-sm font-semibold rounded-lg border border-amber-200 bg-amber-50/70 text-amber-900"
                      />
                      <Lock className="w-3.5 h-3.5 text-amber-600 absolute right-3 top-2.5" />
                    </div>
                  </div>

                  {/* Survey Year Dropdown */}
                  <div>
                    <ManagedDropdown
                      fieldKey="rabi_crop_survey_year"
                      label="Crop & Area Survey Year"
                      value={surveyYear}
                      onChange={(val) => setSurveyYear(val)}
                      defaultOptions={YEAR_OPTIONS}
                      required
                      placeholder="-- Select Survey Year --"
                      accentRingClass="focus:ring-amber-500"
                    />
                  </div>

                  {/* Khasra / Survey Number */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Khasra / Survey Number <span className="text-rose-500">*</span>
                    </label>
                    {beneficiaryLandRecords.length > 0 ? (
                      <select
                        value={selectedLandRecordId}
                        onChange={(e) => {
                          const lr =
                            beneficiaryLandRecords.find((item) => item.id === e.target.value) ||
                            null;
                          applyLandRecord(lr);
                        }}
                        required
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        <option value="">-- Select Khasra / Survey Number --</option>
                        {beneficiaryLandRecords.map((lr) => {
                          const area =
                            parseNonNegNumber(lr.totalLandHoldingHa) > 0
                              ? parseNonNegNumber(lr.totalLandHoldingHa)
                              : parseNonNegNumber(lr.cultivableAreaHa);
                          return (
                            <option key={lr.id} value={lr.id}>
                              {lr.khasraNumber || 'Unnamed Khasra'} — {formatArea(area)} ha (
                              {lr.ownershipType || 'Land'})
                            </option>
                          );
                        })}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={khasraNumber}
                        onChange={(e) => setKhasraNumber(e.target.value)}
                        placeholder={
                          uniqueId
                            ? 'Enter Khasra / Survey Number'
                            : 'Select Beneficiary first to auto-fetch Khasra'
                        }
                        required
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    )}
                  </div>

                  {/* Land Ownership */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Land Ownership {linkedLandRecord ? '(Auto-fetch)' : ''}
                    </label>
                    <input
                      type="text"
                      value={landOwnership}
                      readOnly={Boolean(linkedLandRecord)}
                      onChange={(e) => setLandOwnership(e.target.value)}
                      placeholder={linkedLandRecord ? 'Auto-fetched' : 'e.g. Self-owned Land'}
                      className={`w-full px-3 py-2 text-sm rounded-lg border ${
                        linkedLandRecord
                          ? 'border-slate-200 bg-slate-50 text-slate-700'
                          : 'border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500'
                      }`}
                    />
                  </div>

                  {/* Soil Type */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Soil Type {linkedLandRecord ? '(Auto-fetch)' : ''}
                    </label>
                    <input
                      type="text"
                      value={soilType}
                      readOnly={Boolean(linkedLandRecord)}
                      onChange={(e) => setSoilType(e.target.value)}
                      placeholder={linkedLandRecord ? 'Auto-fetched' : 'e.g. Black Cotton, Loamy'}
                      className={`w-full px-3 py-2 text-sm rounded-lg border ${
                        linkedLandRecord
                          ? 'border-slate-200 bg-slate-50 text-slate-700'
                          : 'border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500'
                      }`}
                    />
                  </div>

                  {/* Total Area (ha) */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Total Area (ha){' '}
                      {linkedLandRecord ? '(Auto-fetch from Khasra)' : ''}{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={linkedLandRecord ? String(totalAreaHa) : totalAreaInput}
                      readOnly={Boolean(linkedLandRecord)}
                      onChange={(e) => setTotalAreaInput(e.target.value)}
                      placeholder="0.00"
                      required
                      className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border ${
                        linkedLandRecord
                          ? 'border-slate-200 bg-slate-50 text-slate-900 font-semibold'
                          : 'border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500'
                      }`}
                    />
                  </div>
                </div>
              </section>

              {/* Section 4: Area Utilization & Fallow Calculation */}
              <section className="space-y-4">
                <div className="pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    4. Area Utilization &amp; Fallow Calculation (ha)
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Rule: Total Area Sown + Total Area in Other Use &le; Total Area (ha)
                  </span>
                </div>

                {/* Live Area Reconciliation Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                    <div className="text-[11px] font-medium text-slate-500">Total Area</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {formatArea(totalAreaHa)}{' '}
                      <span className="text-xs font-normal text-slate-500">ha</span>
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-lg border ${
                      sownExceedsTotal || combinedExceedsTotal
                        ? 'border-rose-300 bg-rose-50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-500">
                      Total Area Sown (Rabi)
                    </div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
                        sownExceedsTotal || combinedExceedsTotal
                          ? 'text-rose-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {formatArea(totalAreaSownHa)}{' '}
                      <span className="text-xs font-normal text-slate-500">ha</span>
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-lg border ${
                      combinedExceedsTotal
                        ? 'border-rose-300 bg-rose-50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-500">
                      Total Area in Other Use
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {formatArea(totalAreaInOtherUseHa)}{' '}
                      <span className="text-xs font-normal text-slate-500">ha</span>
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-lg border ${
                      combinedExceedsTotal
                        ? 'border-rose-300 bg-rose-50'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-500">
                      Fallow Area (Auto)
                    </div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
                        combinedExceedsTotal ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {combinedExceedsTotal
                        ? `-${formatArea(Math.abs(rawFallowAreaHa))}`
                        : formatArea(fallowAreaHa)}{' '}
                      <span className="text-xs font-normal text-slate-500">ha</span>
                    </div>
                  </div>
                </div>

                {combinedExceedsTotal && (
                  <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      Total Area Sown ({formatArea(totalAreaSownHa)} ha) + Total Area in Other Use (
                      {formatArea(totalAreaInOtherUseHa)} ha) ={' '}
                      <strong className="font-mono tabular-nums">
                        {formatArea(combinedUsedAreaHa)} ha
                      </strong>
                      , which exceeds Total Area (
                      <strong className="font-mono tabular-nums">
                        {formatArea(totalAreaHa)} ha
                      </strong>
                      ).
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Total Area Sown (ha) */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Total Area Sown (ha) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={totalAreaHa > 0 ? totalAreaHa : undefined}
                      value={isSownAreaLockedToZero ? '0' : totalAreaSownInput}
                      disabled={isSownAreaLockedToZero}
                      onChange={(e) => handleTotalAreaSownChange(e.target.value)}
                      placeholder="0.00"
                      className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2 ${
                        sownExceedsTotal || combinedExceedsTotal
                          ? 'border-rose-400 bg-rose-50 text-rose-900 focus:ring-rose-500'
                          : isSownAreaLockedToZero
                            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                            : 'border-slate-300 bg-white text-slate-900 focus:ring-amber-500'
                      }`}
                    />
                    {isSownAreaLockedToZero ? (
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-700">
                        <span>
                          {hasFallowCropSelected
                            ? 'Fallow selected — Sown, Irrigated & Prod locked to 0.'
                            : '0 crops sown — Sown, Irrigated & Prod locked to 0.'}
                        </span>
                        <button
                          type="button"
                          onClick={handleUnlockFromZeroOrFallow}
                          className="text-amber-800 hover:underline font-semibold shrink-0"
                        >
                          Add Crop
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Max allowed: {formatArea(Math.max(0, totalAreaHa - totalAreaInOtherUseHa))} ha
                      </p>
                    )}
                  </div>

                  {/* Area in Other Use (Multiselect Dropdown) */}
                  <div ref={otherUseDropdownRef} className="relative">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Area in Other Use (Multiselect)
                    </label>
                    <button
                      type="button"
                      onClick={() => setOtherUseDropdownOpen((v) => !v)}
                      className="w-full px-3 py-2 text-sm text-left rounded-lg border border-slate-300 bg-white hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-slate-800">
                        {otherUseTypes.length > 0
                          ? otherUseTypes.join(', ')
                          : '-- Select Other Use (Optional) --'}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          otherUseDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {otherUseDropdownOpen && (
                      <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg py-1">
                        {RABI_AREA_IN_OTHER_USE_OPTIONS.map((opt) => {
                          const checked = otherUseTypes.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => toggleOtherUseOption(opt)}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 transition ${
                                checked
                                  ? 'bg-amber-50/70 text-amber-900 font-medium'
                                  : 'text-slate-700'
                              }`}
                            >
                              <span>{opt}</span>
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center ${
                                  checked
                                    ? 'bg-amber-600 border-amber-600 text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500 mt-1">
                      Each selected option opens an area (ha) field below
                    </p>
                  </div>

                  {/* Total Area in Other Use (Auto-SUM) */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Total Area in Other Use (ha) (Auto SUM)
                    </label>
                    <input
                      type="text"
                      value={formatArea(totalAreaInOtherUseHa)}
                      readOnly
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Sum of selected other-use areas
                    </p>
                  </div>

                  {/* Fallow Area (Auto Formula) */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Fallow Area (ha) (Auto)
                    </label>
                    <input
                      type="text"
                      value={
                        combinedExceedsTotal
                          ? `-${formatArea(Math.abs(rawFallowAreaHa))}`
                          : formatArea(fallowAreaHa)
                      }
                      readOnly
                      className={`w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold rounded-lg border ${
                        combinedExceedsTotal
                          ? 'border-rose-300 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-slate-50 text-slate-900'
                      }`}
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Total − (Sown + Other Use)
                    </p>
                  </div>
                </div>

                {/* Dynamic Area Inputs for Each Selected Other Use Option */}
                {otherUseTypes.length > 0 && (
                  <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Area Breakdown for Selected Other Uses (ha)
                      </span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-800">
                        SUM = {formatArea(totalAreaInOtherUseHa)} ha
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {otherUseTypes.map((opt) => (
                        <div
                          key={opt}
                          className="p-2.5 rounded-lg border border-slate-200 bg-white flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <label className="block text-xs font-medium text-slate-700 truncate mb-1">
                              {opt} (ha) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={otherUseAreaInputs[opt] ?? ''}
                              onChange={(e) => handleOtherUseAreaInput(opt, e.target.value)}
                              placeholder="0.00"
                              required
                              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleOtherUseOption(opt)}
                            className="p-1 text-slate-400 hover:text-rose-600 self-start"
                            title={`Remove ${opt}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Section 5: Number of Crops Sown & Crop Name Selection */}
              <section className="space-y-4">
                <div className="pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    5. Crops Sown (Rabi Season)
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    {isSownAreaExplicitlyZero
                      ? 'Total Area Sown is 0 ha → 0 crops or Fallow only (Irrigated & Production locked to 0)'
                      : 'Enter Number of Crops Sown to open matching Crop Name dropdowns'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Number of Crops Sown <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max={isSownAreaExplicitlyZero && !hasFallowCropSelected ? 1 : 20}
                      value={numberOfCropsInput}
                      onChange={(e) => handleNumberOfCropsChange(e.target.value)}
                      placeholder="0"
                      required
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      {parsedNumCrops === 0
                        ? '0 crops sown — Sown, Irrigated & Production locked to 0'
                        : isSownAreaExplicitlyZero
                          ? 'Total Area Sown is 0 ha — set 0 or select Fallow'
                          : 'At least 1 crop mandatory when Total Area Sown > 0 ha'}
                    </p>
                  </div>

                  {/* Searchable Crop Name Dropdown with Inline Area (ha) */}
                  <div ref={cropDropdownRef} className="md:col-span-2 relative">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Crop Name (Dropdown Selection){' '}
                      {totalAreaSownHa > 0 && <span className="text-rose-500">*</span>}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setCropDropdownOpen((v) => !v);
                        setCropSearchQuery('');
                      }}
                      className="w-full px-3 py-2 text-sm text-left rounded-lg border border-slate-300 bg-white hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 flex items-center justify-between gap-2"
                    >
                      <span
                        className={`truncate ${
                          selectedCropNames.length > 0
                            ? 'text-slate-900 font-medium'
                            : 'text-slate-400'
                        }`}
                      >
                        {selectedCropNames.length > 0
                          ? selectedCropNames
                              .map((name) => {
                                const entry = cropEntries.find((c) => c.cropName === name);
                                const label =
                                  name === 'Other' && entry?.otherCropName
                                    ? `Other (${entry.otherCropName})`
                                    : name;
                                const areaVal = parseNonNegNumber(entry?.areaInput);
                                return areaVal > 0 && name !== 'Fallow'
                                  ? `${label} (${formatArea(areaVal)} ha)`
                                  : label;
                              })
                              .join(', ')
                          : parsedNumCrops === 0
                            ? '0 crops sown (select Fallow or increase count)'
                            : parsedNumCrops && parsedNumCrops >= 1
                              ? `-- Select ${parsedNumCrops} Rabi Crop${parsedNumCrops === 1 ? '' : 's'} & Enter Area (ha) --`
                              : '-- Select Rabi Crop(s) from Dropdown --'}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {parsedNumCrops !== null && parsedNumCrops >= 1 && (
                          <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            {selectedCropNames.length}/{parsedNumCrops}
                          </span>
                        )}
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 transition-transform ${
                            cropDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {cropDropdownOpen && (
                      <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
                        <div className="p-2 border-b border-slate-100 bg-slate-50/80 space-y-1.5">
                          <div className="flex items-center gap-2">
                            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <div className="relative flex-1 min-w-0">
                              <input
                                type="text"
                                value={cropSearchQuery}
                                onChange={(e) => setCropSearchQuery(e.target.value)}
                                placeholder="Search Rabi crop..."
                                className="w-full pl-3 pr-3 py-1.5 text-xs rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                autoFocus
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-0.5">
                            <span>
                              {isSownAreaExplicitlyZero
                                ? 'Total Area Sown is 0 ha — only Fallow allowed'
                                : parsedNumCrops === 0
                                  ? '0 crops sown — select Fallow or increase count'
                                  : parsedNumCrops && parsedNumCrops >= 1
                                    ? `Select ${parsedNumCrops} unique crop${parsedNumCrops === 1 ? '' : 's'} & enter Area (ha) (${selectedCropNames.length}/${parsedNumCrops})`
                                    : 'Pick unique crop(s) & enter Area (ha) beside each'}
                            </span>
                            <div className="flex items-center gap-2.5">
                              {totalAreaSownHa > 0 && !isSownAreaLockedToZero && (
                                <span
                                  className={`font-mono tabular-nums font-semibold ${
                                    cropAreasExceedSown ? 'text-rose-600' : 'text-amber-800'
                                  }`}
                                >
                                  {formatArea(totalCropAllocatedAreaHa)} / {formatArea(totalAreaSownHa)} ha
                                </span>
                              )}
                              {selectedCropNames.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (
                                      parsedNumCrops &&
                                      parsedNumCrops >= 1 &&
                                      !hasFallowCropSelected
                                    ) {
                                      setCropEntries(
                                        Array.from({ length: parsedNumCrops }, () => ({
                                          cropName: '',
                                          areaInput: '',
                                        }))
                                      );
                                    } else {
                                      setCropEntries([]);
                                      setNumberOfCropsInput('');
                                    }
                                  }}
                                  className="text-rose-600 hover:underline font-medium"
                                >
                                  Clear
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setCropDropdownOpen(false)}
                                className="px-2 py-0.5 rounded bg-amber-700 hover:bg-amber-800 text-white font-semibold"
                              >
                                Done
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="max-h-72 overflow-y-auto py-1 divide-y divide-slate-100">
                          {filteredCropDropdownOptions.length === 0 ? (
                            <div className="px-3 py-4 text-xs text-slate-500 text-center">
                              No matching Rabi crop found.
                            </div>
                          ) : (
                            filteredCropDropdownOptions.map((crop) => {
                              const matchedEntry = cropEntries.find(
                                (e) => e.cropName.trim().toLowerCase() === crop.trim().toLowerCase()
                              );
                              const isSelected = Boolean(matchedEntry);
                              const isLimitReached =
                                !isSelected &&
                                crop !== 'Fallow' &&
                                parsedNumCrops !== null &&
                                parsedNumCrops >= 2 &&
                                selectedCropNames.length >= parsedNumCrops;
                              const isBlockedByZero =
                                crop !== 'Fallow' &&
                                (parsedNumCrops === 0 ||
                                  (totalAreaSownInput.trim() !== '' &&
                                    parseNonNegNumber(totalAreaSownInput) === 0));
                              const disabledOpt = isLimitReached || isBlockedByZero;

                              return (
                                <div
                                  key={crop}
                                  className={`px-3 py-2 flex items-center justify-between gap-2 transition ${
                                    isSelected
                                      ? 'bg-amber-50/90'
                                      : disabledOpt
                                        ? 'bg-slate-50/40'
                                        : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    disabled={disabledOpt}
                                    onClick={() => handleToggleCropFromDropdown(crop)}
                                    className={`flex-1 text-left text-xs flex items-center gap-2 min-w-0 ${
                                      isSelected
                                        ? 'text-amber-900 font-semibold'
                                        : disabledOpt
                                          ? 'text-slate-400 cursor-not-allowed'
                                          : 'text-slate-700'
                                    }`}
                                  >
                                    <span
                                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                        isSelected
                                          ? 'bg-amber-600 border-amber-600 text-white'
                                          : 'border-slate-300 bg-white'
                                      }`}
                                    >
                                      {isSelected && <Check className="w-3 h-3" />}
                                    </span>
                                    <span className="truncate">{crop}</span>
                                  </button>

                                  {isSelected && crop !== 'Fallow' && !isSownAreaLockedToZero && (
                                    <div
                                      className="flex items-center gap-1.5 shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={matchedEntry?.areaInput ?? ''}
                                        onChange={(e) =>
                                          handleCropAreaByNameChange(crop, e.target.value)
                                        }
                                        placeholder="Area (ha)"
                                        aria-label={`${crop} Area (ha)`}
                                        className={`w-24 px-2 py-1 text-xs font-mono tabular-nums rounded-md border bg-white focus:outline-none focus:ring-2 ${
                                          cropAreasExceedSown
                                            ? 'border-rose-400 focus:ring-rose-500 text-rose-900'
                                            : 'border-amber-300 focus:ring-amber-500 text-slate-900'
                                        }`}
                                      />
                                      <span className="text-[11px] font-medium text-slate-500">
                                        ha
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500 mt-1">
                      Select each crop once (duplicates blocked) and enter its Area (ha) inline or in the cards below
                    </p>
                  </div>
                </div>

                {/* Dynamic Crop Name & Area (ha) Selection Blocks (1..N) */}
                {cropEntries.length > 0 && (
                  <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Rabi Crop Selection &amp; Area (ha) ({cropEntries.length}{' '}
                        {cropEntries.length === 1 ? 'Crop' : 'Crops'})
                      </span>
                      {hasFallowCropSelected ? (
                        <span className="text-[11px] font-medium text-amber-700">
                          Fallow selected — Sown Area, Irrigated Area &amp; Production locked to 0
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-mono tabular-nums font-semibold ${
                            cropAreasExceedSown ? 'text-rose-700' : 'text-amber-800'
                          }`}
                        >
                          Crop Area Sum: {formatArea(totalCropAllocatedAreaHa)} ha / Sown:{' '}
                          {formatArea(totalAreaSownHa)} ha
                          {totalAreaSownHa > 0 && !cropAreasExceedSown
                            ? ` (Remaining: ${formatArea(remainingCropAreaHa)} ha)`
                            : ''}
                        </span>
                      )}
                    </div>

                    {cropAreasExceedSown && (
                      <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>
                          Sum of crop-wise areas ({formatArea(totalCropAllocatedAreaHa)} ha) exceeds
                          Total Area Sown ({formatArea(totalAreaSownHa)} ha). Please adjust crop
                          areas.
                        </span>
                      </div>
                    )}

                    {duplicateCropNames.length > 0 && (
                      <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>
                          Duplicate crop selected ({duplicateCropNames.join(', ')}). The same crop
                          cannot be selected twice.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {cropEntries.map((entry, idx) => {
                        const availableCropOptions =
                          totalAreaSownInput.trim() !== '' &&
                          parseNonNegNumber(totalAreaSownInput) === 0
                            ? (['Fallow'] as const)
                            : RABI_SURVEY_CROP_OPTIONS;
                        const takenInOtherSlots = new Set(
                          cropEntries
                            .filter((_, otherIdx) => otherIdx !== idx)
                            .map((other) => other.cropName.trim().toLowerCase())
                            .filter(Boolean)
                        );
                        const isFallowSlot = entry.cropName === 'Fallow';
                        const displayCropLabel =
                          entry.cropName === 'Other' && entry.otherCropName?.trim()
                            ? `Other (${entry.otherCropName.trim()})`
                            : entry.cropName || `Crop ${idx + 1}`;
                        return (
                          <div
                            key={idx}
                            className="p-3 rounded-lg border border-slate-200 bg-white space-y-2"
                          >
                            <label className="block text-xs font-medium text-slate-700">
                              Crop {idx + 1} Name <span className="text-rose-500">*</span>
                            </label>
                            <select
                              value={entry.cropName}
                              onChange={(e) =>
                                handleCropEntryChange(idx, 'cropName', e.target.value)
                              }
                              required
                              className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                            >
                              <option value="">-- Select Rabi Crop --</option>
                              {availableCropOptions.map((crop) => {
                                const isTaken =
                                  crop !== 'Fallow' &&
                                  takenInOtherSlots.has(crop.trim().toLowerCase());
                                return (
                                  <option key={crop} value={crop} disabled={isTaken}>
                                    {isTaken ? `${crop} (Already Selected)` : crop}
                                  </option>
                                );
                              })}
                            </select>

                            {entry.cropName === 'Other' && (
                              <input
                                type="text"
                                value={entry.otherCropName || ''}
                                onChange={(e) =>
                                  handleCropEntryChange(idx, 'otherCropName', e.target.value)
                                }
                                placeholder="Specify other Rabi crop name"
                                required
                                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                            )}

                            {entry.cropName && (
                              <div className="pt-1">
                                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                  {displayCropLabel} — Area (ha){' '}
                                  {!isFallowSlot && !isSownAreaLockedToZero && (
                                    <span className="text-rose-500">*</span>
                                  )}
                                </label>
                                <div className="relative">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    max={totalAreaSownHa > 0 ? totalAreaSownHa : undefined}
                                    value={
                                      isFallowSlot || isSownAreaLockedToZero
                                        ? '0'
                                        : entry.areaInput
                                    }
                                    disabled={isFallowSlot || isSownAreaLockedToZero}
                                    onChange={(e) =>
                                      handleCropEntryChange(idx, 'areaInput', e.target.value)
                                    }
                                    placeholder="0.00"
                                    required={!isFallowSlot && !isSownAreaLockedToZero}
                                    className={`w-full px-2.5 py-1.5 pr-9 text-sm font-mono tabular-nums rounded-md border focus:outline-none focus:ring-2 ${
                                      isFallowSlot || isSownAreaLockedToZero
                                        ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                                        : cropAreasExceedSown
                                          ? 'border-rose-400 bg-rose-50 text-rose-900 focus:ring-rose-500'
                                          : 'border-slate-300 bg-white text-slate-900 focus:ring-amber-500'
                                    }`}
                                  />
                                  <span className="text-[11px] text-slate-400 font-medium absolute right-2.5 top-2 pointer-events-none">
                                    ha
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              {/* Section 6: Irrigation System, Sources, Type & Source-Wise Reconciliation */}
              <section className="space-y-4">
                <div className="pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-sky-600" />
                    6. Irrigation Arrangement, Type &amp; Source-Wise Area (ha)
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Rule: Source-Wise Total = Irrigation Type Total &le; Total Area Sown (ha)
                  </span>
                </div>

                {/* Top row: Irrigation System, Source of Irrigation (hidden when Rainfed), Supported By (hidden when Rainfed/None) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  {/* Irrigation System / Arrangement */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Irrigation System / Arrangement{' '}
                      {!isSownAreaLockedToZero && <span className="text-rose-500">*</span>}
                    </label>
                    <select
                      value={isSownAreaLockedToZero ? 'Unirrigated (Rainfed)' : irrigationSystem}
                      disabled={isSownAreaLockedToZero}
                      onChange={(e) =>
                        handleIrrigationSystemChange(e.target.value as RabiIrrigationSystem)
                      }
                      required={!isSownAreaLockedToZero}
                      className={`w-full px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                        isSownAreaLockedToZero
                          ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                          : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    >
                      <option value="">-- Select Irrigation System --</option>
                      {RABI_IRRIGATION_SYSTEM_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    {isRainfed && (
                      <p className="text-[11px] text-amber-700 mt-1">
                        Unirrigated (Rainfed) selected — Irrigation Sources, Type &amp; Source-Wise areas locked to 0.
                      </p>
                    )}
                  </div>

                  {/* Source of Irrigation (Multiselect — Hidden when Unirrigated (Rainfed) or Fallow/0) */}
                  {!hideSourceOfIrrigation && (
                    <div ref={irrigationSourceDropdownRef} className="relative">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Source of Irrigation (Multiselect){' '}
                        <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setIrrigationSourceDropdownOpen((v) => !v)}
                        className="w-full px-3 py-2 text-sm text-left rounded-lg border border-slate-300 bg-white hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 flex items-center justify-between gap-2"
                      >
                        <span
                          className={`truncate ${
                            irrigationSources.length > 0 ? 'text-slate-900 font-medium' : 'text-slate-400'
                          }`}
                        >
                          {irrigationSources.length > 0
                            ? irrigationSources.join(', ')
                            : '-- Select Irrigation Source(s) --'}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                            irrigationSourceDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {irrigationSourceDropdownOpen && (
                        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg py-1 max-h-60 overflow-y-auto">
                          {RABI_IRRIGATION_SOURCE_OPTIONS.map((src) => {
                            const checked = irrigationSources.includes(src);
                            return (
                              <button
                                key={src}
                                type="button"
                                onClick={() => toggleIrrigationSource(src)}
                                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 transition ${
                                  checked
                                    ? src === 'None'
                                      ? 'bg-amber-50 text-amber-900 font-semibold'
                                      : 'bg-sky-50/80 text-sky-900 font-semibold'
                                    : 'text-slate-700'
                                }`}
                              >
                                <span>{src}</span>
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center ${
                                    checked
                                      ? src === 'None'
                                        ? 'bg-amber-600 border-amber-600 text-white'
                                        : 'bg-sky-600 border-sky-600 text-white'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <p className="text-[11px] text-slate-500 mt-1">
                        {hasNoneSource
                          ? 'None selected — all irrigation areas & support field locked/hidden.'
                          : 'Only selected sources enable corresponding source-wise area fields below.'}
                      </p>
                    </div>
                  )}

                  {/* Source of Irrigation Supported By — Hidden when Unirrigated (Rainfed) or None */}
                  {!hideIrrigationSupportedBy && (
                    <div>
                      <ManagedDropdown
                        fieldKey="rabi_irrigation_supported_by"
                        label="Source of Irrigation Supported By"
                        value={irrigationSupportedBy}
                        onChange={(val) => {
                          setIrrigationSupportedBy(val);
                          setFormError(null);
                        }}
                        defaultOptions={[...RABI_IRRIGATION_SUPPORTED_BY_OPTIONS]}
                        required
                        placeholder="-- Select Supported By --"
                        accentRingClass="focus:ring-sky-500"
                      />
                    </div>
                  )}
                </div>

                {/* Other Source / Structure Name (Shown when Other is selected or Other Structure Area > 0) */}
                {showOtherSourceNameField && (
                  <div className="p-3.5 rounded-lg border border-sky-200 bg-sky-50/50">
                    <label className="block text-xs font-semibold text-sky-900 mb-1">
                      Other Source / Structure Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={otherIrrigationSourceName}
                      onChange={(e) => {
                        setOtherIrrigationSourceName(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="Enter name of other irrigation source / structure (e.g. Canal, Nala Lift, Stop Dam)"
                      required
                      className="w-full px-3 py-2 text-sm rounded-lg border border-sky-300 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                )}

                {/* Live Irrigation Reconciliation Strip */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div
                    className={`p-3 rounded-lg border ${
                      irrigatedExceedsSown
                        ? 'border-rose-300 bg-rose-50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-500">
                      Total Irrigated Area (Irrigation Type)
                    </div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
                        irrigatedExceedsSown ? 'text-rose-700' : 'text-sky-700'
                      }`}
                    >
                      {formatArea(totalIrrigatedAreaHa)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {formatArea(totalAreaSownHa)} ha sown
                      </span>
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-lg border ${
                      sourceWiseMismatch
                        ? 'border-rose-300 bg-rose-50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-500">
                      Source-Wise Rabi Irrigated Area (Auto SUM)
                    </div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
                        sourceWiseMismatch ? 'text-rose-700' : 'text-sky-700'
                      }`}
                    >
                      {formatArea(sourceWiseTotalIrrigatedAreaHa)}{' '}
                      <span className="text-xs font-normal text-slate-500">ha</span>
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-lg border flex flex-col justify-center ${
                      irrigatedExceedsSown || sourceWiseMismatch
                        ? 'border-rose-300 bg-rose-50 text-rose-800'
                        : 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                    }`}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider">
                      Irrigation Reconciliation
                    </div>
                    <div className="text-xs font-medium mt-0.5 flex items-center gap-1.5">
                      {irrigatedExceedsSown ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Exceeds Total Area Sown ({formatArea(totalAreaSownHa)} ha)</span>
                        </>
                      ) : sourceWiseMismatch ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Mismatch by {formatArea(Math.abs(sourceWiseDiffHa))} ha (must match Type Total)
                          </span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isIrrigationLockedZero
                              ? 'Locked at 0.00 ha (Rainfed / None / Fallow)'
                              : 'Matched — Source-Wise = Irrigation Type Total'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Irrigation Type Grid */}
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Irrigation Type — Method-Wise Irrigated Area (ha)
                    </span>
                    {isIrrigationLockedZero && (
                      <span className="text-[11px] font-medium text-amber-700 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Disabled &amp; locked to 0 ha
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        1. Sprinkler / Nozzle (ha)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={isIrrigationLockedZero ? '0' : irrigatedSprinklerInput}
                        disabled={isIrrigationLockedZero}
                        onChange={(e) => {
                          setIrrigatedSprinklerInput(e.target.value);
                          setFormError(null);
                        }}
                        placeholder="0.00"
                        className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                          isIrrigationLockedZero
                            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        2. Drip (ha)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={isIrrigationLockedZero ? '0' : irrigatedDripInput}
                        disabled={isIrrigationLockedZero}
                        onChange={(e) => {
                          setIrrigatedDripInput(e.target.value);
                          setFormError(null);
                        }}
                        placeholder="0.00"
                        className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                          isIrrigationLockedZero
                            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        3. Raingun (ha)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={isIrrigationLockedZero ? '0' : irrigatedRaingunInput}
                        disabled={isIrrigationLockedZero}
                        onChange={(e) => {
                          setIrrigatedRaingunInput(e.target.value);
                          setFormError(null);
                        }}
                        placeholder="0.00"
                        className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                          isIrrigationLockedZero
                            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        4. Surface / Flood (ha)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={isIrrigationLockedZero ? '0' : irrigatedSurfaceFloodInput}
                        disabled={isIrrigationLockedZero}
                        onChange={(e) => {
                          setIrrigatedSurfaceFloodInput(e.target.value);
                          setFormError(null);
                        }}
                        placeholder="0.00"
                        className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                          isIrrigationLockedZero
                            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        5. Total Irrigated Area (ha)
                      </label>
                      <input
                        type="text"
                        value={formatArea(totalIrrigatedAreaHa)}
                        readOnly
                        className={`w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold rounded-lg border ${
                          irrigatedExceedsSown
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : 'border-sky-200 bg-sky-50/70 text-sky-900'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Source-Wise Rabi Irrigated Area Grid */}
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Source-Wise Rabi Irrigated Area (ha)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {isIrrigationLockedZero
                        ? 'All sources locked to 0 ha'
                        : 'Fields activate only for sources checked in "Source of Irrigation" above'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {sourceAreaRows.map((row, idx) => {
                      const enabled = isSourceEnabled(row.label);
                      return (
                        <div key={row.label}>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            {idx + 1}. {'displayLabel' in row ? row.displayLabel : `${row.label} (ha)`}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={enabled ? row.value : '0'}
                            disabled={!enabled}
                            onChange={(e) => {
                              row.onChange(e.target.value);
                              setFormError(null);
                            }}
                            placeholder="0.00"
                            className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                              !enabled
                                ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          />
                        </div>
                      );
                    })}
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Source-Wise Total (ha) (Auto SUM)
                      </label>
                      <input
                        type="text"
                        value={formatArea(sourceWiseTotalIrrigatedAreaHa)}
                        readOnly
                        className={`w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold rounded-lg border ${
                          sourceWiseMismatch
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : 'border-sky-200 bg-sky-50/70 text-sky-900'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 7: Production & Harvest Economics */}
              <section className="space-y-4">
                <div className="pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    7. Production &amp; Harvest Economics
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Net Income = Gross Value of Produce − Cost of Cultivation (negative allowed for loss)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Total Production (Quintal)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={isSownAreaLockedToZero ? '0' : totalProductionInput}
                      disabled={isSownAreaLockedToZero}
                      onChange={(e) => setTotalProductionInput(e.target.value)}
                      placeholder="0.00"
                      className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                        isSownAreaLockedToZero
                          ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                          : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                    {isSownAreaLockedToZero && (
                      <p className="text-[11px] text-amber-700 mt-1">
                        Locked to 0 (Fallow / 0 crops sown)
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Gross Value of Produce (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={grossValueInput}
                      onChange={(e) => setGrossValueInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Cost of Cultivation (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={costOfCultivationInput}
                      onChange={(e) => setCostOfCultivationInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Net Income (₹) (Auto)
                    </label>
                    <input
                      type="text"
                      value={formatInr(netIncome)}
                      readOnly
                      className={`w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold rounded-lg border ${
                        netIncome < 0
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                      }`}
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Gross Value − Cost of Cultivation
                    </p>
                  </div>
                </div>
              </section>

              {/* Submit Bar */}
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-3">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => resetForm(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={
                    !canEdit ||
                    submitting ||
                    sownExceedsTotal ||
                    combinedExceedsTotal ||
                    cropAreasExceedSown ||
                    duplicateCropNames.length > 0 ||
                    irrigatedExceedsSown ||
                    sourceWiseMismatch
                  }
                  className="px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 transition"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Saving...'
                      : editingId
                        ? 'Update Rabi Crop Survey'
                        : 'Save Rabi Crop Survey'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Saved Surveys Table */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Saved Rabi Crop &amp; Area Surveys ({filteredRecords.length})
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                All recorded Rabi crop, area allocation, irrigation reconciliation, production, and net income entries
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Search farmer, ID, Khasra, crop..."
                    className="pl-3 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 w-56"
                  />
                </div>
              </div>
              {savedYears.length > 0 && (
                <select
                  value={tableYearFilter}
                  onChange={(e) => setTableYearFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">All Years</option>
                  {savedYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              )}
              {savedVillages.length > 0 && (
                <select
                  value={tableVillageFilter}
                  onChange={(e) => setTableVillageFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">All Villages</option>
                  {savedVillages.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              )}
              {savedFamilies.length > 0 && (
                <select
                  value={tableFamilyFilter}
                  onChange={(e) => setTableFamilyFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 max-w-[200px]"
                  title="Filter by Family Unique ID"
                >
                  <option value="">All Families ({savedFamilies.length})</option>
                  {savedFamilies.map((f) => (
                    <option key={f.familyUniqueId} value={f.familyUniqueId}>
                      {f.familyUniqueId} ({f.count})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleExportTableCSV}
                disabled={filteredRecords.length === 0}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3">Farmer / Unique ID</th>
                  <th className="px-4 py-3">Village &amp; Year</th>
                  <th className="px-4 py-3">Khasra &amp; Soil</th>
                  <th className="px-4 py-3 text-right">Total / Sown (ha)</th>
                  <th className="px-4 py-3 text-right">Irrigated (ha)</th>
                  <th className="px-4 py-3">Irrigation System &amp; Sources</th>
                  <th className="px-4 py-3">Crops Sown</th>
                  <th className="px-4 py-3 text-right">Prod (Qtl)</th>
                  <th className="px-4 py-3 text-right">Net Income</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-10 text-center text-slate-500">
                      No Rabi Crop &amp; Area Survey records found yet.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((rec) => {
                    const rowEditable = canModifyRow(rec);
                    const famId = getRecordFamilyId(rec);
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{rec.farmerName}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            ID #{rec.uniqueId} · {rec.category || '—'} · {rec.gender || '—'}
                          </div>
                          {famId && (
                            <div className="mt-0.5">
                              <span className="inline-block text-[10px] font-mono font-semibold bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.5 rounded">
                                Fam: {famId}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{rec.village}</div>
                          <div className="text-[11px] text-slate-500">
                            Rabi · {formatYearFY(rec.surveyYear, rec.entryDate) || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-slate-800">{rec.khasraNumber || '—'}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[150px]">
                            {rec.soilType || rec.landOwnership || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className="text-slate-800">{formatArea(rec.totalAreaHa)}</div>
                          <div className="text-[11px] font-semibold text-amber-700">
                            Sown: {formatArea(rec.totalAreaSownHa)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-sky-700">
                          {formatArea(rec.totalIrrigatedAreaHa ?? 0)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">
                            {rec.irrigationSystem || '—'}
                          </div>
                          <div
                            className="text-[11px] text-slate-500 max-w-[180px] truncate"
                            title={(rec.irrigationSources || []).join(', ')}
                          >
                            {(rec.irrigationSources || []).length > 0
                              ? rec.irrigationSources.join(', ')
                              : 'Rainfed / None'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div
                            className="font-medium text-slate-800 max-w-[180px] truncate"
                            title={rec.cropNamesSummary}
                          >
                            {rec.cropNamesSummary || 'Fallow'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {rec.numberOfCropsSown} crop{rec.numberOfCropsSown === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                          {Number(rec.totalProductionQuintal ?? 0).toFixed(2)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${
                            (rec.netIncome ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatInr(rec.netIncome ?? 0)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(rec)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition"
                              title="View full survey details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {rowEditable && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => loadRecordForEdit(rec)}
                                  className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-md transition"
                                  title="Edit survey"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {confirmDeleteId === rec.id ? (
                                  <div className="inline-flex items-center gap-1 ml-1">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await onDelete(rec.id);
                                        setConfirmDeleteId(null);
                                        showToast('success', 'Rabi survey record deleted.');
                                      }}
                                      className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded hover:bg-rose-700"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-1.5 py-1 text-[11px] bg-slate-100 text-slate-600 rounded hover:bg-slate-200"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(rec.id)}
                                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md transition"
                                    title="Delete survey"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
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

      <RecordDetailModal
        isOpen={Boolean(viewingRecord)}
        title={
          viewingRecord
            ? `Rabi Crop & Area Survey — ${viewingRecord.farmerName}`
            : 'Rabi Crop & Area Survey'
        }
        subtitle={
          viewingRecord
            ? `Khasra ${viewingRecord.khasraNumber || '—'} · ${viewingRecord.village} · Rabi ${formatYearFY(viewingRecord.surveyYear, viewingRecord.entryDate)}`
            : undefined
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        canEdit={Boolean(viewingRecord && canModifyRow(viewingRecord))}
        onEdit={
          viewingRecord
            ? () => {
                const target = viewingRecord;
                setViewingRecord(null);
                loadRecordForEdit(target);
              }
            : undefined
        }
      />
    </div>
  );
}
