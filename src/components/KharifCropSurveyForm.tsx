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
  KharifCropEntry,
  KharifCropSurveyRecord,
  LandRecord,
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

export const AREA_IN_OTHER_USE_OPTIONS = [
  'Horticulture',
  'Grassland',
  'Plantation',
  'Other Use',
] as const;

export const KHARIF_SURVEY_CROP_OPTIONS = [
  'Paddy (Rice)',
  'Maize',
  'Pigeon Pea (Arhar / Tur)',
  'Cotton',
  'Soybean',
  'Sugarcane',
  'Groundnut',
  'Sesame (Til)',
  'Black Gram (Urad)',
  'Green Gram (Moong)',
  'Sorghum (Jowar)',
  'Pearl Millet (Bajra)',
  'Finger Millet (Ragi)',
  'Kodo Millet',
  'Little Millet (Kutki)',
  'Foxtail Millet (Kangni)',
  'Barnyard Millet (Sanwa)',
  'Cowpea (Lobia)',
  'Horse Gram (Kulthi)',
  'Niger Seed (Ramtil)',
  'Castor',
  'Jute',
  'Vegetables',
  'Fodder',
  'Fallow',
  'Other',
] as const;

interface KharifCropEntryDraft {
  cropName: string;
  otherCropName?: string;
  areaInput: string;
}

interface KharifCropSurveyFormProps {
  kharifCropSurveys: KharifCropSurveyRecord[];
  beneficiaries: Beneficiary[];
  landRecords: LandRecord[];
  onAdd: (record: KharifCropSurveyRecord) => Promise<void> | void;
  onUpdate: (record: KharifCropSurveyRecord) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: KharifCropSurveyRecord | null;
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

export default function KharifCropSurveyForm({
  kharifCropSurveys,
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
}: KharifCropSurveyFormProps) {
  const { profile, permissions } = useAuth();
  const { showToast } = useToast();
  const resolveGeo = useGeoSelectionResolver();

  const canEdit = Boolean(permissions?.canEdit);

  // 1. Organizations, Projects & Geographic Hierarchy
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

  // 5. Crops Sown & Harvest Economics
  const [numberOfCropsInput, setNumberOfCropsInput] = useState('');
  const [cropEntries, setCropEntries] = useState<KharifCropEntryDraft[]>([]);
  const [cropDropdownOpen, setCropDropdownOpen] = useState(false);
  const [cropSearchQuery, setCropSearchQuery] = useState('');
  const cropDropdownRef = useRef<HTMLDivElement | null>(null);
  const [totalProductionInput, setTotalProductionInput] = useState('');
  const [grossValueInput, setGrossValueInput] = useState('');
  const [costOfCultivationInput, setCostOfCultivationInput] = useState('');

  // UI & Table state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<KharifCropSurveyRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [tableYearFilter, setTableYearFilter] = useState('');
  const [tableVillageFilter, setTableVillageFilter] = useState('');
  const [tableFamilyFilter, setTableFamilyFilter] = useState('');

  // Close multiselect dropdown on outside click / Escape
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

  // Close crop selection dropdown on outside click / Escape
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

  // Derived numeric calculations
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

  const totalCropAllocatedAreaHa = useMemo(() => {
    if (isSownAreaLockedToZero) return 0;
    let sum = 0;
    for (const c of cropEntries) {
      if (!c.cropName.trim() || c.cropName.trim().toLowerCase() === 'fallow') continue;
      sum += parseNonNegNumber(c.areaInput);
    }
    return Number(sum.toFixed(4));
  }, [cropEntries, isSownAreaLockedToZero]);

  const cropAreasExceedSown =
    totalAreaSownHa > 0 && totalCropAllocatedAreaHa - totalAreaSownHa > 1e-6;
  const remainingCropAreaHa = Math.max(
    0,
    Number((totalAreaSownHa - totalCropAllocatedAreaHa).toFixed(4))
  );

  const grossValue = parseNonNegNumber(grossValueInput);
  const costOfCultivation = parseNonNegNumber(costOfCultivationInput);
  const netIncome = Number((grossValue - costOfCultivation).toFixed(2));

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

  // Handle Beneficiary selection -> auto-fetch personal + geo + Khasra if unique
  const handleSelectBeneficiary = (b: Beneficiary) => {
    setUniqueId(b.uniqueId || '');
    setFarmerName(b.name || '');
    setGender((b.gender as 'Male' | 'Female' | 'Other' | '') || '');
    setFatherHusbandName(b.fatherHusbandName || '');
    setCategory(b.category || '');
    setAadhaarNo(b.aadhaarNo || '');
    setMobileNo(b.mobileNo || '');
    setFormError(null);

    // Reconcile geo hierarchy with beneficiary details if fields are empty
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

    // Find matching land records for this beneficiary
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
      // If Total Area Sown = 0, set Number of crop sown to 0 (or restrict crop to Fallow)
      setNumberOfCropsInput('0');
      setCropEntries([]);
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
      // Number of crop sown = 0 -> Kharif Cropped Area (ha) limited to 0
      setTotalAreaSownInput('0');
      setCropEntries([]);
      return;
    }

    // If Total Area Sown is explicitly 0, only allow Fallow (1 slot)
    if (totalAreaSownInput.trim() !== '' && parseNonNegNumber(totalAreaSownInput) === 0) {
      setNumberOfCropsInput('1');
      setCropEntries([{ cropName: 'Fallow', areaInput: '0' }]);
      return;
    }

    // Resize cropEntries to exact `count`, preserving existing selections & areas
    setCropEntries((prev) => {
      const next: KharifCropEntryDraft[] = [];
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
      // Selecting Fallow limits Kharif Cropped Area (ha) to 0
      setTotalAreaSownInput('0');
      setNumberOfCropsInput('1');
      setCropEntries([{ cropName: 'Fallow', areaInput: '0' }]);
      return;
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

  const handleCropAreaByNameChange = (cropName: string, value: string) => {
    setFormError(null);
    setCropEntries((prev) =>
      prev.map((entry) =>
        entry.cropName === cropName ? { ...entry, areaInput: value } : entry
      )
    );
  };

  const handleUnlockFromZeroOrFallow = () => {
    setNumberOfCropsInput('1');
    setCropEntries([{ cropName: '', areaInput: '' }]);
    setTotalAreaSownInput('');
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
        : (KHARIF_SURVEY_CROP_OPTIONS as readonly string[]);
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
      } else {
        setTotalAreaSownInput('0');
        setNumberOfCropsInput('1');
        setCropEntries([{ cropName: 'Fallow', areaInput: '0' }]);
        setCropDropdownOpen(false);
      }
      return;
    }

    // Non-Fallow crop selected while Total Area Sown is explicitly 0 -> blocked
    if (totalAreaSownInput.trim() !== '' && parseNonNegNumber(totalAreaSownInput) === 0) {
      return;
    }

    const existingIdx = cropEntries.findIndex((e) => e.cropName === crop);

    // Unselect if already selected
    if (existingIdx !== -1) {
      setCropEntries((prev) => {
        const next = prev.map((e, i) =>
          i === existingIdx ? { cropName: '', areaInput: '' } : e
        );
        // If user hadn't fixed a count > 1, compact empty slots cleanly
        const targetCount = parsedNumCrops ?? 0;
        if (targetCount <= 0) {
          return next.filter((e) => e.cropName.trim() !== '');
        }
        // Shift filled items first and keep exact targetCount slots
        const filled = next.filter((e) => e.cropName.trim() !== '');
        while (filled.length < targetCount) filled.push({ cropName: '', areaInput: '' });
        return filled.slice(0, targetCount);
      });
      return;
    }

    // If Number of Crops Sown is blank (not entered yet) -> auto-add and sync count
    if (parsedNumCrops === null) {
      const filled = cropEntries.filter(
        (e) => e.cropName.trim() !== '' && e.cropName !== 'Fallow'
      );
      const nextEntries: KharifCropEntryDraft[] = [
        ...filled,
        crop === 'Other'
          ? { cropName: 'Other', otherCropName: '', areaInput: '' }
          : { cropName: crop, areaInput: '' },
      ];
      setCropEntries(nextEntries);
      setNumberOfCropsInput(String(nextEntries.length));
      return;
    }

    // If Number of Crops Sown is 1 -> set single slot and keep dropdown open so Area (ha) can be entered immediately
    if (parsedNumCrops === 1) {
      const prevArea = cropEntries[0]?.areaInput || '';
      setCropEntries([
        crop === 'Other'
          ? { cropName: 'Other', otherCropName: '', areaInput: prevArea }
          : { cropName: crop, areaInput: prevArea },
      ]);
      return;
    }

    // If Number of Crops Sown >= 2 -> fill first empty slot up to parsedNumCrops limit
    if (parsedNumCrops >= 2) {
      const filled = cropEntries.filter(
        (e) => e.cropName.trim() !== '' && e.cropName !== 'Fallow'
      );
      if (filled.length >= parsedNumCrops) {
        return;
      }
      const nextFilled: KharifCropEntryDraft[] = [
        ...filled,
        crop === 'Other'
          ? { cropName: 'Other', otherCropName: '', areaInput: '' }
          : { cropName: crop, areaInput: '' },
      ];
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
    setTotalProductionInput('');
    setGrossValueInput('');
    setCostOfCultivationInput('');
    setFormError(null);
  };

  const loadRecordForEdit = (rec: KharifCropSurveyRecord) => {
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

    // Match linked LandRecord if present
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
          typeof entry.areaHa === 'number' && Number.isFinite(entry.areaHa) && entry.areaHa > 0
            ? String(entry.areaHa)
            : entry.cropName === 'Fallow'
              ? '0'
              : '',
      }))
    );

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

    // Validate each selected other-use option has a valid non-negative area
    for (const opt of otherUseTypes) {
      const valStr = String(otherUseAreaInputs[opt] ?? '').trim();
      if (!valStr || Number(valStr) <= 0) {
        setFormError(`Please enter area (ha) > 0 for selected Other Use option: ${opt}.`);
        return;
      }
    }

    // Validate coupled Number of crops sown <-> Total Area Sown <-> Crop Name rules
    const effectiveNumCrops = parsedNumCrops ?? 0;
    if (totalAreaSownHa > 0) {
      if (effectiveNumCrops < 1) {
        setFormError(
          'Number of Crops Sown must be at least 1 when Total Area Sown (Kharif Cropped Area) is greater than 0 ha.'
        );
        return;
      }
      if (cropEntries.length < effectiveNumCrops) {
        setFormError(`Please select all ${effectiveNumCrops} Crop Name(s).`);
        return;
      }
      for (let i = 0; i < effectiveNumCrops; i++) {
        const entry = cropEntries[i];
        if (!entry || !entry.cropName.trim()) {
          setFormError(`Please select Crop Name for Crop ${i + 1}.`);
          return;
        }
        if (entry.cropName === 'Fallow') {
          setFormError(
            'Crop is set to Fallow, so Total Area Sown (Kharif Cropped Area) must be 0 ha.'
          );
          return;
        }
        if (entry.cropName === 'Other' && !entry.otherCropName?.trim()) {
          setFormError(`Please specify the Other Crop Name for Crop ${i + 1}.`);
          return;
        }
        const entryArea = parseNonNegNumber(entry.areaInput);
        if (!String(entry.areaInput ?? '').trim() || entryArea <= 0) {
          const displayCrop =
            entry.cropName === 'Other' && entry.otherCropName?.trim()
              ? entry.otherCropName.trim()
              : entry.cropName;
          setFormError(`Please enter Area (ha) > 0 for Crop ${i + 1} (${displayCrop}).`);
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
      // Total Area Sown = 0 -> Number of crops sown must be 0 or crop restricted to Fallow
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

    const finalEntries: KharifCropEntry[] =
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
              const baseLabel =
                c.cropName === 'Other' && c.otherCropName
                  ? `Other (${c.otherCropName})`
                  : c.cropName;
              if (typeof c.areaHa === 'number' && c.areaHa > 0) {
                return `${baseLabel} (${c.areaHa.toFixed(2)} ha)`;
              }
              return baseLabel;
            })
            .join(', ')
        : 'Fallow';

    const payload: KharifCropSurveyRecord = {
      id: editingId || `kharif_survey_${generateId()}`,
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
      surveySeason: 'Kharif',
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
      totalProductionQuintal: Number(parseNonNegNumber(totalProductionInput).toFixed(3)),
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
          `Updated Kharif Crop & Area Survey for ${payload.farmerName} (Khasra ${payload.khasraNumber}).`
        );
        resetForm(true);
      } else {
        await onAdd(payload);
        showToast(
          'success',
          `Saved Kharif Crop & Area Survey for ${payload.farmerName} (Khasra ${payload.khasraNumber}).`
        );
        resetForm(true);
      }
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save Kharif Crop & Area Survey record.');
    } finally {
      setSubmitting(false);
    }
  };

  // Summary table filtering
  const savedYears = useMemo(() => {
    const set = new Set<string>();
    kharifCropSurveys.forEach((r) => {
      const y = formatYearFY(r.surveyYear, r.entryDate);
      if (y) set.add(y);
    });
    return Array.from(set).sort();
  }, [kharifCropSurveys]);

  const savedVillages = useMemo(() => {
    const set = new Set<string>();
    kharifCropSurveys.forEach((r) => {
      if (r.village) set.add(r.village);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [kharifCropSurveys]);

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

  const getRecordFamilyId = (rec: KharifCropSurveyRecord): string => {
    const uidKey = String(rec.uniqueId || '').trim().toLowerCase();
    if (!uidKey) return '';
    return familyByUniqueIdMap.get(uidKey) || resolveBeneficiaryFamilyUniqueId({ uniqueId: rec.uniqueId });
  };

  const savedFamilies = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of kharifCropSurveys) {
      const fam = getRecordFamilyId(r);
      if (fam) counts.set(fam, (counts.get(fam) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([familyUniqueId, count]) => ({ familyUniqueId, count }))
      .sort((a, b) => a.familyUniqueId.localeCompare(b.familyUniqueId));
  }, [kharifCropSurveys, familyByUniqueIdMap]);

  const filteredRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return kharifCropSurveys.filter((rec) => {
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
  }, [kharifCropSurveys, tableSearch, tableYearFilter, tableVillageFilter, tableFamilyFilter, familyByUniqueIdMap]);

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
      'Survey Season': rec.surveySeason || 'Kharif',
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
      'Crop-Wise Area (ha)': Array.isArray(rec.cropEntries) && rec.cropEntries.length > 0
        ? rec.cropEntries
            .map((c) => {
              const label =
                c.cropName === 'Other' && c.otherCropName
                  ? `Other (${c.otherCropName})`
                  : c.cropName;
              return typeof c.areaHa === 'number'
                ? `${label}: ${c.areaHa.toFixed(2)}`
                : label;
            })
            .join('; ')
        : '',
      'Total Production (Quintal)': Number(rec.totalProductionQuintal ?? 0).toFixed(2),
      'Gross Value of Produce (INR)': Number(rec.grossValueOfProduce ?? 0).toFixed(2),
      'Cost of Cultivation (INR)': Number(rec.costOfCultivation ?? 0).toFixed(2),
      'Net Income (INR)': Number(rec.netIncome ?? 0).toFixed(2),
      'Entry Date': rec.entryDate || '',
    }));
    onExportCSV(rows, 'Kharif_Crop_Area_Survey');
  };

  const canModifyRow = (rec: KharifCropSurveyRecord) =>
    Boolean(profile && canEditRecordForProfile(profile, rec, 'kharifCropSurvey'));

  return (
    <div className="space-y-6">
      {hideEntryForm && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-800">
            <ClipboardList className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>Kharif Crop &amp; Area Survey</strong> entry form is currently hidden.
            </span>
          </div>
          {onShowEntryForm && canEdit && (
            <button
              type="button"
              onClick={onShowEntryForm}
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition"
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
                <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <Sprout className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Kharif Crop &amp; Area Survey
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Surveys · Auto-linked with Beneficiary Master &amp; Land Records Khasra data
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
              {/* Section 1: Organizations, Projects & Geographic Hierarchy */}
              <section className="space-y-3">
                <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    1. Organizations, Projects &amp; Geographic Hierarchy
                  </h4>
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
                  {/* Season (Fixed Kharif) */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Crop &amp; Area Survey Season
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value="Kharif"
                        readOnly
                        className="w-full px-3 py-2 pr-9 text-sm font-semibold rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-900"
                      />
                      <Lock className="w-3.5 h-3.5 text-emerald-600 absolute right-3 top-2.5" />
                    </div>
                  </div>

                  {/* Survey Year Dropdown */}
                  <div>
                    <ManagedDropdown
                      fieldKey="kharif_crop_survey_year"
                      label="Crop & Area Survey Year"
                      value={surveyYear}
                      onChange={(val) => setSurveyYear(val)}
                      defaultOptions={YEAR_OPTIONS}
                      required
                      placeholder="-- Select Survey Year --"
                      accentRingClass="focus:ring-emerald-500"
                    />
                  </div>

                  {/* Khasra / Survey Number (Auto-fetch dropdown from Land Records) */}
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
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    )}
                  </div>

                  {/* Land Ownership (Auto-fetch) */}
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
                          : 'border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500'
                      }`}
                    />
                  </div>

                  {/* Soil Type (Auto-fetch) */}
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
                          : 'border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500'
                      }`}
                    />
                  </div>

                  {/* Total Area (ha) (Auto-fetch based on Khasra / Survey Number) */}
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
                          : 'border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500'
                      }`}
                    />
                  </div>
                </div>
              </section>

              {/* Section 4: Land Utilization & Area Allocation */}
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
                      {formatArea(totalAreaHa)} <span className="text-xs font-normal text-slate-500">ha</span>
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
                      Total Area Sown (Kharif)
                    </div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
                        sownExceedsTotal || combinedExceedsTotal
                          ? 'text-rose-700'
                          : 'text-emerald-700'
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
                      ) by{' '}
                      <strong className="font-mono tabular-nums">
                        {formatArea(Math.abs(rawFallowAreaHa))} ha
                      </strong>
                      .
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Total Area Sown (ha) */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Total Area Sown / Kharif Cropped Area (ha){' '}
                      <span className="text-rose-500">*</span>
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
                            : 'border-slate-300 bg-white text-slate-900 focus:ring-emerald-500'
                      }`}
                    />
                    {isSownAreaLockedToZero ? (
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-700">
                        <span>
                          {hasFallowCropSelected
                            ? 'Crop is Fallow — limited to 0 ha.'
                            : '0 crops sown — limited to 0 ha.'}
                        </span>
                        <button
                          type="button"
                          onClick={handleUnlockFromZeroOrFallow}
                          className="text-emerald-700 hover:underline font-medium shrink-0"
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
                      className="w-full px-3 py-2 text-sm text-left rounded-lg border border-slate-300 bg-white hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 flex items-center justify-between gap-2"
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
                        {AREA_IN_OTHER_USE_OPTIONS.map((opt) => {
                          const checked = otherUseTypes.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => toggleOtherUseOption(opt)}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 transition ${
                                checked ? 'bg-emerald-50/70 text-emerald-900 font-medium' : 'text-slate-700'
                              }`}
                            >
                              <span>{opt}</span>
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center ${
                                  checked
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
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
                      Select 1 or more options to enter area (ha) for each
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
                              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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

              {/* Section 5: Crops Sown & Harvest Economics */}
              <section className="space-y-4">
                <div className="pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    5. Crops Sown, Production &amp; Net Income
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    {isSownAreaExplicitlyZero
                      ? 'Total Area Sown is 0 ha → 0 crops or Fallow only'
                      : 'Enter Number of Crops Sown to open corresponding crop selectors'}
                  </span>
                </div>

                {/* Number of Crops Sown + Always-Visible Crop Name Dropdown */}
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
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      {parsedNumCrops === 0
                        ? '0 crops sown — Kharif Cropped Area is limited to 0 ha'
                        : isSownAreaExplicitlyZero
                          ? 'Total Area Sown is 0 ha — set 0 or select Fallow'
                          : 'Select matching number of crops from the dropdown'}
                    </p>
                  </div>

                  {/* Always-Visible Searchable Crop Name Dropdown */}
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
                      className="w-full px-3 py-2 text-sm text-left rounded-lg border border-slate-300 bg-white hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 flex items-center justify-between gap-2"
                    >
                      <span
                        className={`truncate ${
                          selectedCropNames.length > 0 ? 'text-slate-900 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {selectedCropNames.length > 0
                          ? selectedCropNames
                              .map((name) => {
                                const entry = cropEntries.find((c) => c.cropName === name);
                                const baseLabel =
                                  name === 'Other' && entry?.otherCropName
                                    ? `Other (${entry.otherCropName})`
                                    : name;
                                const areaVal = parseNonNegNumber(entry?.areaInput);
                                return areaVal > 0
                                  ? `${baseLabel} (${formatArea(areaVal)} ha)`
                                  : baseLabel;
                              })
                              .join(', ')
                          : parsedNumCrops === 0
                            ? '0 crops sown (select Fallow or increase count)'
                            : parsedNumCrops && parsedNumCrops >= 1
                              ? `-- Select ${parsedNumCrops} Crop${parsedNumCrops === 1 ? '' : 's'} from Dropdown --`
                              : '-- Select Crop(s) from Dropdown --'}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {parsedNumCrops !== null && parsedNumCrops >= 1 && (
                          <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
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
                                placeholder="Search Kharif crop..."
                                className="w-full pl-3 pr-3 py-1.5 text-xs rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                autoFocus
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5 gap-2">
                            <span className="truncate">
                              {isSownAreaExplicitlyZero
                                ? 'Total Area Sown is 0 ha — only Fallow allowed'
                                : parsedNumCrops === 0
                                  ? '0 crops sown — select Fallow or increase count'
                                  : parsedNumCrops && parsedNumCrops >= 1
                                    ? `Select ${parsedNumCrops} crop${parsedNumCrops === 1 ? '' : 's'} (${selectedCropNames.length}/${parsedNumCrops}) & enter Area (ha)`
                                    : 'Pick crop(s) & enter Area (ha) for each selected crop'}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {selectedCropNames.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (parsedNumCrops && parsedNumCrops >= 1 && !hasFallowCropSelected) {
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
                                className="px-2 py-0.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                              >
                                Done
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="max-h-64 overflow-y-auto py-1">
                          {filteredCropDropdownOptions.length === 0 ? (
                            <div className="px-3 py-4 text-xs text-slate-500 text-center">
                              No matching crop found.
                            </div>
                          ) : (
                            filteredCropDropdownOptions.map((crop) => {
                              const matchedEntry = cropEntries.find((e) => e.cropName === crop);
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
                                  className={`w-full px-3 py-1.5 text-xs flex items-center justify-between gap-2 transition ${
                                    isSelected
                                      ? 'bg-emerald-50/90 text-emerald-900 font-semibold'
                                      : disabledOpt
                                        ? 'text-slate-400 bg-slate-50/40'
                                        : 'text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    disabled={disabledOpt}
                                    onClick={() => handleToggleCropFromDropdown(crop)}
                                    className={`flex-1 flex items-center gap-2 text-left py-0.5 min-w-0 ${
                                      disabledOpt ? 'cursor-not-allowed' : 'cursor-pointer'
                                    }`}
                                  >
                                    <span
                                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                        isSelected
                                          ? 'bg-emerald-600 border-emerald-600 text-white'
                                          : 'border-slate-300 bg-white'
                                      }`}
                                    >
                                      {isSelected && <Check className="w-3 h-3" />}
                                    </span>
                                    <span className="truncate">{crop}</span>
                                  </button>

                                  {isSelected && crop !== 'Fallow' && (
                                    <div
                                      className="flex items-center gap-1.5 shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        max={totalAreaSownHa > 0 ? totalAreaSownHa : undefined}
                                        value={matchedEntry?.areaInput ?? ''}
                                        onChange={(e) =>
                                          handleCropAreaByNameChange(crop, e.target.value)
                                        }
                                        placeholder="Area"
                                        aria-label={`${crop} Area in hectares`}
                                        className="w-24 px-2 py-1 text-xs font-mono tabular-nums text-right rounded border border-emerald-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                      />
                                      <span className="text-[11px] font-medium text-emerald-800">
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
                      {isSownAreaExplicitlyZero && !hasFallowCropSelected
                        ? 'Total Area Sown is 0 ha — keep 0 crops or select Fallow from dropdown.'
                        : 'Select crops from the dropdown and enter Area (ha) for each selected crop.'}
                    </p>
                  </div>
                </div>

                {/* Dynamic Crop Name & Crop-Wise Area Selection Blocks (1..N) */}
                {cropEntries.length > 0 && (
                  <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Crop Selection &amp; Area (ha) ({cropEntries.length}{' '}
                        {cropEntries.length === 1 ? 'Crop' : 'Crops'})
                      </span>
                      {hasFallowCropSelected ? (
                        <span className="text-[11px] font-medium text-amber-700">
                          Fallow selected — Kharif Cropped Area locked to 0 ha
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-mono tabular-nums font-semibold ${
                            cropAreasExceedSown
                              ? 'text-rose-700'
                              : totalAreaSownHa > 0 &&
                                  Math.abs(totalCropAllocatedAreaHa - totalAreaSownHa) <= 1e-4
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }`}
                        >
                          Crop Area Sum: {formatArea(totalCropAllocatedAreaHa)} ha
                          {totalAreaSownHa > 0 && (
                            <>
                              {' '}
                              / Sown: {formatArea(totalAreaSownHa)} ha
                              {!cropAreasExceedSown && remainingCropAreaHa > 0 && (
                                <span className="text-slate-500 font-normal">
                                  {' '}
                                  (Remaining: {formatArea(remainingCropAreaHa)} ha)
                                </span>
                              )}
                            </>
                          )}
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {cropEntries.map((entry, idx) => {
                        const availableCropOptions =
                          totalAreaSownInput.trim() !== '' &&
                          parseNonNegNumber(totalAreaSownInput) === 0
                            ? (['Fallow'] as const)
                            : KHARIF_SURVEY_CROP_OPTIONS;
                        const isFallowSlot =
                          entry.cropName === 'Fallow' || isSownAreaLockedToZero;
                        const displayCropLabel =
                          entry.cropName === 'Other' && entry.otherCropName?.trim()
                            ? entry.otherCropName.trim()
                            : entry.cropName || `Crop ${idx + 1}`;

                        return (
                          <div
                            key={idx}
                            className="p-3 rounded-lg border border-slate-200 bg-white space-y-2.5"
                          >
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Crop {idx + 1} Name <span className="text-rose-500">*</span>
                              </label>
                              <select
                                value={entry.cropName}
                                onChange={(e) =>
                                  handleCropEntryChange(idx, 'cropName', e.target.value)
                                }
                                required
                                className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                <option value="">-- Select Crop --</option>
                                {availableCropOptions.map((crop) => (
                                  <option key={crop} value={crop}>
                                    {crop}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {entry.cropName === 'Other' && (
                              <input
                                type="text"
                                value={entry.otherCropName || ''}
                                onChange={(e) =>
                                  handleCropEntryChange(idx, 'otherCropName', e.target.value)
                                }
                                placeholder="Specify other crop name"
                                required
                                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            )}

                            {entry.cropName && (
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  {displayCropLabel} — Area (ha){' '}
                                  {!isFallowSlot && <span className="text-rose-500">*</span>}
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={totalAreaSownHa > 0 ? totalAreaSownHa : undefined}
                                  value={isFallowSlot ? '0' : entry.areaInput}
                                  disabled={isFallowSlot}
                                  required={!isFallowSlot && totalAreaSownHa > 0}
                                  onChange={(e) =>
                                    handleCropEntryChange(idx, 'areaInput', e.target.value)
                                  }
                                  placeholder="0.00"
                                  className={`w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border focus:outline-none focus:ring-2 ${
                                    cropAreasExceedSown
                                      ? 'border-rose-400 bg-rose-50 text-rose-900 focus:ring-rose-500'
                                      : isFallowSlot
                                        ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                                        : 'border-slate-300 bg-white text-slate-900 focus:ring-emerald-500'
                                  }`}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Production & Financials */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Total Production (Quintal)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={totalProductionInput}
                      onChange={(e) => setTotalProductionInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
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
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                    cropAreasExceedSown
                  }
                  className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 transition"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Saving...'
                      : editingId
                        ? 'Update Kharif Crop Survey'
                        : 'Save Kharif Crop Survey'}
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
                Saved Kharif Crop &amp; Area Surveys ({filteredRecords.length})
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                All recorded Kharif crop, area allocation, production, and net income entries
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
                    className="pl-3 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 w-56"
                  />
                </div>
              </div>
              {savedYears.length > 0 && (
                <select
                  value={tableYearFilter}
                  onChange={(e) => setTableYearFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[200px]"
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
                  <th className="px-4 py-3 text-right">Total (ha)</th>
                  <th className="px-4 py-3 text-right">Sown (ha)</th>
                  <th className="px-4 py-3 text-right">Other Use (ha)</th>
                  <th className="px-4 py-3 text-right">Fallow (ha)</th>
                  <th className="px-4 py-3">Crops Sown</th>
                  <th className="px-4 py-3 text-right">Prod (Qtl)</th>
                  <th className="px-4 py-3 text-right">Net Income</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-6 py-10 text-center text-slate-500">
                      No Kharif Crop &amp; Area Survey records found yet.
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
                            Kharif · {formatYearFY(rec.surveyYear, rec.entryDate) || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-slate-800">{rec.khasraNumber || '—'}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                            {rec.soilType || rec.landOwnership || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                          {formatArea(rec.totalAreaHa)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-emerald-700">
                          {formatArea(rec.totalAreaSownHa)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatArea(rec.totalAreaInOtherUseHa)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatArea(rec.fallowAreaHa)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800 max-w-[200px] truncate" title={rec.cropNamesSummary}>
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
                                  className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition"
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
                                        showToast('success', 'Survey record deleted.');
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
            ? `Kharif Crop & Area Survey — ${viewingRecord.farmerName}`
            : 'Kharif Crop & Area Survey'
        }
        subtitle={
          viewingRecord
            ? `Khasra ${viewingRecord.khasraNumber || '—'} · ${viewingRecord.village} · Kharif ${formatYearFY(viewingRecord.surveyYear, viewingRecord.entryDate)}`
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
