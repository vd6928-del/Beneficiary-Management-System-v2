/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Beneficiary,
  CostAllocationSelection,
  CostCategoryRecord,
  CostCentreRecord,
  Form1CRAActivity,
  LandRecord,
  MixedIntercroppingFormData,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { sameGeo } from '../lib/geoHierarchy';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import CostAllocationFields, { EMPTY_COST_ALLOCATION } from './CostAllocationFields';
import {
  buildScopedDropdownFieldKey,
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
  YEAR_OPTIONS,
} from './FormFieldControls';
import {
  ADOPTION_SOURCE_OPTIONS,
  CRA_THEME_LABEL,
  CROP_ROTATION_SEASONS,
  CROPPING_PATTERN_OPTIONS,
  CropRotationSeason,
  IRRIGATION_SOURCE_OPTIONS,
  MIXED_INTERCROPPING_CROPS_MAP,
  MIXED_INTERCROPPING_FORM_KEY,
  MIXED_INTERCROPPING_FORM_LABEL,
} from '../data/dynamicFormConsole';
import MultiSelectDropdown from './MultiSelectDropdown';
import {
  AlertTriangle,
  Download,
  Droplets,
  Edit2,
  Eye,
  Filter,
  Info,
  Layers,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Trash2,
  UserCheck,
  Wheat,
  X,
} from 'lucide-react';

interface MixedIntercroppingFormProps {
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

interface KhasraDropdownItem {
  key: string;
  landRecordId: string;
  khasra: string;
  totalLandHoldingHa: number;
  cultivableAreaHa: number;
  soilTypes: string[];
  irrigationSources: string[];
}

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

export function isMixedIntercroppingActivity(act: Form1CRAActivity): boolean {
  const fd = act.formData as Partial<MixedIntercroppingFormData> | undefined;
  return (
    fd?.relatedFormKey === MIXED_INTERCROPPING_FORM_KEY ||
    act.activityName === MIXED_INTERCROPPING_FORM_LABEL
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

function buildKhasraDropdownItems(records: LandRecord[]): KhasraDropdownItem[] {
  const items: KhasraDropdownItem[] = [];
  records.forEach((lr) => {
    const tokens = splitKhasraTokens(lr.khasraNumber);
    tokens.forEach((khasra) => {
      items.push({
        key: `${lr.id}::${khasra}`,
        landRecordId: lr.id,
        khasra,
        totalLandHoldingHa: Number(lr.totalLandHoldingHa) || 0,
        cultivableAreaHa: Number(lr.cultivableAreaHa) || 0,
        soilTypes: Array.isArray(lr.soilTypes) ? lr.soilTypes.filter(Boolean) : [],
        irrigationSources: Array.isArray(lr.irrigationSources)
          ? lr.irrigationSources.filter(Boolean)
          : [],
      });
    });
  });
  return items;
}

function formatCropValue(crop: string, otherVal?: string): string {
  if (!crop) return '—';
  return crop === 'Other' && otherVal?.trim() ? `Other (${otherVal.trim()})` : crop;
}

function formatCompanionCrops(crops: string[], otherVal?: string): string {
  if (!Array.isArray(crops) || crops.length === 0) return '—';
  return crops
    .map((c) => (c === 'Other' && otherVal?.trim() ? `Other (${otherVal.trim()})` : c))
    .join(', ');
}

function hasFallowConflict(primaryCrop: string, companionCrops: string[]): string | null {
  const p = primaryCrop.trim();
  const cList = companionCrops.map((c) => c.trim()).filter(Boolean);
  const hasCompanionFallow = cList.includes('Fallow');
  const hasCompanionActive = cList.some((c) => c !== 'Fallow');

  if (p === 'Fallow' && hasCompanionActive) {
    return 'Fallow cannot be mixed with active crops. Clear active Companion Crop(s) or choose an active Primary Crop.';
  }
  if (hasCompanionFallow && p && p !== 'Fallow') {
    return 'Fallow cannot be selected in Companion / Inter-mixed Crop(s) when an active Primary / Main Crop is chosen.';
  }
  if (hasCompanionFallow && hasCompanionActive) {
    return 'Fallow cannot be combined with other active Companion / Inter-mixed Crop(s).';
  }
  return null;
}

export default function MixedIntercroppingForm({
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
}: MixedIntercroppingFormProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject, getOptions } = usePortalConfig();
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

  // Land Record & Khasra dropdown auto-fetch fields
  const [selectedLandRecordId, setSelectedLandRecordId] = useState('');
  const [selectedKhasraKey, setSelectedKhasraKey] = useState('');
  const [khasraNumber, setKhasraNumber] = useState('');
  const [totalRakbaHa, setTotalRakbaHa] = useState('');
  const [cultivableAreaHa, setCultivableAreaHa] = useState<number>(0);
  const [soilTypes, setSoilTypes] = useState<string[]>([]);
  const [soilTypeManual, setSoilTypeManual] = useState('');
  const [irrigationSources, setIrrigationSources] = useState<string[]>([]);
  const [hasAutoRakba, setHasAutoRakba] = useState(false);
  const [hasAutoSoil, setHasAutoSoil] = useState(false);
  const [hasAutoIrrigation, setHasAutoIrrigation] = useState(false);

  // Mixed & Intercropping Details
  const [year, setYear] = useState<string>(() => getDefaultCurrentYear());
  const [season, setSeason] = useState<CropRotationSeason>('Kharif');
  const [sowingDate, setSowingDate] = useState('');
  const [primaryCrop, setPrimaryCrop] = useState('');
  const [primaryCropOther, setPrimaryCropOther] = useState('');
  const [companionCrops, setCompanionCrops] = useState<string[]>([]);
  const [companionCropsOther, setCompanionCropsOther] = useState('');
  const [seedVarietyUsed, setSeedVarietyUsed] = useState('');
  const [croppingPattern, setCroppingPattern] = useState('');
  const [croppingPatternOther, setCroppingPatternOther] = useState('');
  const [areaUnderMixedCroppingHa, setAreaUnderMixedCroppingHa] = useState('');
  const [adoptionSource, setAdoptionSource] = useState('');
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);
  const [remarks, setRemarks] = useState('');

  // Register Filters & View Modal
  const [searchQuery, setSearchQuery] = useState('');
  const [seasonFilter, setSeasonFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [viewingRecord, setViewingRecord] = useState<Form1CRAActivity | null>(null);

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
    () => buildKhasraDropdownItems(matchedLandRecords),
    [matchedLandRecords]
  );

  const applyLandRecordItem = (
    lr: LandRecord | null,
    khasraLabel: string,
    choiceKey: string
  ) => {
    setSelectedKhasraKey(choiceKey);
    if (!lr) {
      setSelectedLandRecordId('');
      setKhasraNumber(khasraLabel);
      setTotalRakbaHa('');
      setCultivableAreaHa(0);
      setSoilTypes([]);
      setSoilTypeManual('');
      setIrrigationSources([]);
      setHasAutoRakba(false);
      setHasAutoSoil(false);
      setHasAutoIrrigation(false);
      return;
    }

    setSelectedLandRecordId(lr.id);
    setKhasraNumber(khasraLabel || lr.khasraNumber || '');

    const rakba = Number(lr.totalLandHoldingHa) || 0;
    if (rakba > 0) {
      setTotalRakbaHa(String(Number(rakba.toFixed(4))));
      setHasAutoRakba(true);
    } else {
      setTotalRakbaHa('');
      setHasAutoRakba(false);
    }

    const cultivable = Number(lr.cultivableAreaHa) || 0;
    setCultivableAreaHa(cultivable);

    const soils = Array.isArray(lr.soilTypes) ? lr.soilTypes.filter(Boolean) : [];
    setSoilTypes(soils);
    setSoilTypeManual(soils.join(', '));
    setHasAutoSoil(soils.length > 0);

    const irr = Array.isArray(lr.irrigationSources) ? lr.irrigationSources.filter(Boolean) : [];
    setIrrigationSources(irr);
    setHasAutoIrrigation(irr.length > 0);
  };

  const handleSelectKhasraDropdown = (choiceKey: string) => {
    if (!choiceKey) {
      applyLandRecordItem(null, '', '');
      return;
    }
    const chosen = khasraChoices.find((c) => c.key === choiceKey);
    if (!chosen) return;
    const lr = matchedLandRecords.find((item) => item.id === chosen.landRecordId) || null;
    applyLandRecordItem(lr, chosen.khasra, chosen.key);
  };

  const handleSelectBeneficiary = (b: Beneficiary) => {
    const farmerLands = findLandRecordsForFarmer(b);
    const primaryLand = farmerLands[0] || null;
    const farmerKhasras = buildKhasraDropdownItems(farmerLands);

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

    if (farmerKhasras.length === 1) {
      const only = farmerKhasras[0];
      const lr = farmerLands.find((item) => item.id === only.landRecordId) || null;
      applyLandRecordItem(lr, only.khasra, only.key);
    } else if (farmerKhasras.length > 1) {
      // Multiple Khasras exist: keep dropdown unselected until farmer picks exact Khasra
      applyLandRecordItem(null, '', '');
    } else if (farmerLands.length === 1 && primaryLand) {
      applyLandRecordItem(primaryLand, primaryLand.khasraNumber || '', '');
    } else {
      applyLandRecordItem(null, '', '');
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
    applyLandRecordItem(null, '', '');
  };

  const resetForm = (keepGeo = false) => {
    setEditingId(null);
    clearLinkedBeneficiary();
    setYear(getDefaultCurrentYear());
    setSeason('Kharif');
    setSowingDate('');
    setPrimaryCrop('');
    setPrimaryCropOther('');
    setCompanionCrops([]);
    setCompanionCropsOther('');
    setSeedVarietyUsed('');
    setCroppingPattern('');
    setCroppingPatternOther('');
    setAreaUnderMixedCroppingHa('');
    setAdoptionSource('');
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setRemarks('');
    setFormError(null);
    if (!keepGeo) {
      setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    }
    onClearExternalEdit?.();
  };

  const handleStartEdit = (rec: Form1CRAActivity) => {
    const fd = (rec.formData || {}) as Partial<MixedIntercroppingFormData>;
    const matchedBen = beneficiaryByUniqueId.get((rec.uniqueId || '').trim().toLowerCase()) || null;
    const farmerLands = findLandRecordsForFarmer(matchedBen, rec.uniqueId);
    const farmerKhasras = buildKhasraDropdownItems(farmerLands);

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

    const matchedChoice = farmerKhasras.find(
      (c) =>
        c.khasra.toLowerCase() === (fd.khasraNumber || '').trim().toLowerCase() &&
        (!fd.landRecordId || c.landRecordId === fd.landRecordId)
    );
    const matchedLr =
      (fd.landRecordId && farmerLands.find((lr) => lr.id === fd.landRecordId)) ||
      (matchedChoice && farmerLands.find((lr) => lr.id === matchedChoice.landRecordId)) ||
      null;

    setSelectedLandRecordId(matchedLr?.id || fd.landRecordId || '');
    setSelectedKhasraKey(matchedChoice?.key || '');
    setKhasraNumber(fd.khasraNumber || '');

    const rakba = Number(fd.totalRakbaHa ?? matchedLr?.totalLandHoldingHa ?? 0);
    setTotalRakbaHa(Number.isFinite(rakba) && rakba > 0 ? String(rakba) : '');
    setHasAutoRakba(Boolean(matchedLr && (Number(matchedLr.totalLandHoldingHa) || 0) > 0));

    const cultivable = Number(
      matchedLr?.cultivableAreaHa ?? fd.cultivableAreaHa ?? 0
    );
    setCultivableAreaHa(Number.isFinite(cultivable) && cultivable > 0 ? cultivable : 0);

    const soils = Array.isArray(fd.soilTypes) ? fd.soilTypes.filter(Boolean) : [];
    setSoilTypes(soils);
    setSoilTypeManual(soils.join(', '));
    setHasAutoSoil(Boolean(matchedLr && (matchedLr.soilTypes || []).length > 0));

    const irr = Array.isArray(fd.irrigationSources) ? fd.irrigationSources.filter(Boolean) : [];
    setIrrigationSources(irr);
    setHasAutoIrrigation(Boolean(matchedLr && (matchedLr.irrigationSources || []).length > 0));

    setYear(rec.year || getDefaultCurrentYear());
    const resolvedSeason: CropRotationSeason =
      rec.season === 'Rabi'
        ? 'Rabi'
        : rec.season === 'Zayad' || rec.season === 'Zaid'
          ? 'Zayad'
          : 'Kharif';
    setSeason(resolvedSeason);
    setSowingDate(fd.sowingDate || '');
    setPrimaryCrop(fd.primaryCrop || '');
    setPrimaryCropOther(fd.primaryCropOther || '');
    setCompanionCrops(Array.isArray(fd.companionCrops) ? fd.companionCrops : []);
    setCompanionCropsOther(fd.companionCropsOther || '');
    setSeedVarietyUsed(fd.seedVarietyUsed || '');
    setCroppingPattern(fd.croppingPattern || '');
    setCroppingPatternOther(fd.croppingPatternOther || '');
    setAreaUnderMixedCroppingHa(
      fd.areaUnderMixedCroppingHa !== undefined
        ? String(fd.areaUnderMixedCroppingHa)
        : rec.unit1Value
          ? String(rec.unit1Value)
          : ''
    );
    setAdoptionSource(fd.adoptionSource || '');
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
    if (externalEditRecord && isMixedIntercroppingActivity(externalEditRecord)) {
      handleStartEdit(externalEditRecord);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  // Season change re-validates crop selections against the new season's lists
  const handleSeasonChange = (nextSeason: CropRotationSeason) => {
    setSeason(nextSeason);
    const primaryKey = buildScopedDropdownFieldKey(
      'cra_mixed_intercropping.primary_crop',
      nextSeason
    );
    const companionKey = buildScopedDropdownFieldKey(
      'cra_mixed_intercropping.companion_crops',
      nextSeason
    );
    const allowedPrimary = new Set(
      getOptions(primaryKey, MIXED_INTERCROPPING_CROPS_MAP[nextSeason])
    );
    const allowedCompanion = new Set(
      getOptions(companionKey, MIXED_INTERCROPPING_CROPS_MAP[nextSeason])
    );
    if (primaryCrop && !allowedPrimary.has(primaryCrop)) {
      setPrimaryCrop('');
      setPrimaryCropOther('');
    }
    setCompanionCrops((prev) => prev.filter((c) => allowedCompanion.has(c)));
  };

  // Enforce Fallow rule on Primary / Main Crop change
  const handlePrimaryCropChange = (nextPrimary: string) => {
    setPrimaryCrop(nextPrimary);
    if (nextPrimary !== 'Other') {
      setPrimaryCropOther('');
    }
    if (nextPrimary === 'Fallow') {
      // Prevent mixing Fallow with active companion crops
      setCompanionCrops(['Fallow']);
      setCompanionCropsOther('');
    } else if (nextPrimary && companionCrops.includes('Fallow')) {
      // Prevent keeping Fallow when an active Primary crop is chosen
      setCompanionCrops((prev) => prev.filter((c) => c !== 'Fallow'));
    }
  };

  // Enforce Fallow rule on Companion / Inter-mixed Crop(s) change
  const handleCompanionCropsChange = (nextList: string[]) => {
    if (primaryCrop === 'Fallow') {
      // Only Fallow (or empty) allowed when Primary is Fallow
      setCompanionCrops(nextList.includes('Fallow') ? ['Fallow'] : []);
      return;
    }
    if (primaryCrop && primaryCrop !== 'Fallow') {
      // Active Primary Crop is chosen: strip Fallow so it cannot be mixed with an active crop
      setCompanionCrops(nextList.filter((c) => c !== 'Fallow'));
      return;
    }
    if (nextList.includes('Fallow')) {
      setCompanionCrops(['Fallow']);
      setCompanionCropsOther('');
      return;
    }
    setCompanionCrops(nextList);
  };

  // Cultivable Area upper bound: selected LandRecord's cultivableAreaHa, or total across farmer's LandRecords
  const maxCultivableLimit = useMemo(() => {
    if (cultivableAreaHa > 0) return cultivableAreaHa;
    const farmerSum = matchedLandRecords.reduce(
      (sum, lr) => sum + (Number(lr.cultivableAreaHa) || 0),
      0
    );
    return farmerSum > 0 ? Number(farmerSum.toFixed(4)) : 0;
  }, [cultivableAreaHa, matchedLandRecords]);

  const parsedAreaVal = areaUnderMixedCroppingHa.trim()
    ? Number(areaUnderMixedCroppingHa)
    : NaN;
  const areaExceedsCultivable =
    maxCultivableLimit > 0 &&
    Number.isFinite(parsedAreaVal) &&
    parsedAreaVal > maxCultivableLimit;

  const fallowConflictMessage = hasFallowConflict(primaryCrop, companionCrops);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!(geo.villageName || '').trim()) {
      setFormError('Please select Organization, Project & Geographic Hierarchy (including Village).');
      return;
    }
    if (!uniqueId.trim() && !farmerName.trim()) {
      setFormError('Please select a Beneficiary / Farmer to auto-fetch farmer and land details.');
      return;
    }
    if (khasraChoices.length > 1 && !selectedKhasraKey && !khasraNumber.trim()) {
      setFormError(
        'Please select the Khasra / Survey Number from the dropdown before saving.'
      );
      return;
    }
    if (!year) {
      setFormError('Please select Year.');
      return;
    }
    if (sowingDate && sowingDate > todayYmd) {
      setFormError('Sowing Date cannot be in the future (must be <= Today).');
      return;
    }
    if (!primaryCrop.trim()) {
      setFormError(`Please select Primary / Main Crop for ${season} season.`);
      return;
    }
    if (primaryCrop !== 'Fallow' && companionCrops.length === 0) {
      setFormError(
        `Please select at least one Companion / Inter-mixed Crop for ${season} season.`
      );
      return;
    }
    const fallowErr = hasFallowConflict(primaryCrop, companionCrops);
    if (fallowErr) {
      setFormError(fallowErr);
      return;
    }
    if (!croppingPattern.trim()) {
      setFormError('Please select Cropping Pattern / Layout.');
      return;
    }
    if (
      !areaUnderMixedCroppingHa.trim() ||
      !Number.isFinite(parsedAreaVal) ||
      parsedAreaVal <= 0
    ) {
      setFormError('Area Under Mixed/Inter Cropping (ha) must be greater than 0.');
      return;
    }
    if (maxCultivableLimit > 0 && parsedAreaVal > maxCultivableLimit) {
      setFormError(
        `Area Under Mixed/Inter Cropping (${parsedAreaVal} ha) cannot exceed the linked Cultivable Area (${maxCultivableLimit} ha).`
      );
      return;
    }
    if (!adoptionSource.trim()) {
      setFormError('Please select Adoption Source / Reason.');
      return;
    }

    const finalSoils =
      soilTypes.length > 0
        ? soilTypes
        : soilTypeManual
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

    const parsedRakba = totalRakbaHa.trim() ? Number(totalRakbaHa) : 0;
    const existing = editingId ? activities.find((a) => a.id === editingId) : null;

    const formData: MixedIntercroppingFormData = {
      relatedFormKey: MIXED_INTERCROPPING_FORM_KEY,
      landRecordId: selectedLandRecordId || undefined,
      aadhaarNo: aadhaarNo.trim(),
      mobileNo: mobileNo.trim(),
      khasraNumber: khasraNumber.trim(),
      totalRakbaHa: Number.isFinite(parsedRakba) ? Number(parsedRakba.toFixed(4)) : 0,
      cultivableAreaHa: maxCultivableLimit,
      soilTypes: finalSoils,
      sowingDate: sowingDate || '',
      primaryCrop: primaryCrop.trim(),
      primaryCropOther: primaryCrop === 'Other' ? primaryCropOther.trim() : '',
      companionCrops:
        primaryCrop === 'Fallow'
          ? companionCrops.includes('Fallow')
            ? ['Fallow']
            : []
          : [...companionCrops],
      companionCropsOther: companionCrops.includes('Other') ? companionCropsOther.trim() : '',
      seedVarietyUsed: seedVarietyUsed.trim(),
      croppingPattern: croppingPattern.trim(),
      croppingPatternOther: croppingPattern === 'Other' ? croppingPatternOther.trim() : '',
      areaUnderMixedCroppingHa: Number(parsedAreaVal.toFixed(4)),
      irrigationSources: [...irrigationSources],
      adoptionSource: adoptionSource.trim(),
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
      year,
      season,
      theme: CRA_THEME_LABEL,
      activityName: MIXED_INTERCROPPING_FORM_LABEL,
      unit1Name: 'Area Under Mixed/Inter Cropping (ha)',
      unit1Value: Number(parsedAreaVal.toFixed(4)),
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
      setFormError(err?.message || 'Unable to save Mixed & Intercropping record right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const mixedRecords = useMemo(
    () => activities.filter(isMixedIntercroppingActivity),
    [activities]
  );

  const distinctYears = useMemo(
    () =>
      Array.from(
        new Set<string>(mixedRecords.map((r) => String(r.year || '').trim()).filter(Boolean))
      ).sort((a, b) => b.localeCompare(a)),
    [mixedRecords]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mixedRecords.filter((r) => {
      if (seasonFilter !== 'ALL' && r.season !== seasonFilter) return false;
      if (yearFilter !== 'ALL' && r.year !== yearFilter) return false;
      if (!q) return true;
      const fd = (r.formData || {}) as Partial<MixedIntercroppingFormData>;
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
        r.season,
        fd.aadhaarNo,
        fd.mobileNo,
        fd.khasraNumber,
        fd.primaryCrop,
        ...(fd.companionCrops || []),
        fd.seedVarietyUsed,
        fd.croppingPattern,
        fd.adoptionSource,
        r.costCategoryName,
        r.costCentreName,
        ...(fd.soilTypes || []),
        ...(fd.irrigationSources || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [mixedRecords, searchQuery, seasonFilter, yearFilter]);

  const kpis = useMemo(() => {
    let totalArea = 0;
    const uniqueFarmers = new Set<string>();
    let demoAdopted = 0;
    filteredRecords.forEach((r) => {
      const fd = (r.formData || {}) as Partial<MixedIntercroppingFormData>;
      totalArea += Number(fd.areaUnderMixedCroppingHa ?? r.unit1Value ?? 0) || 0;
      if (r.uniqueId || r.nameOfFarmer) {
        uniqueFarmers.add((r.uniqueId || r.nameOfFarmer).trim().toLowerCase());
      }
      if (fd.adoptionSource === 'Project Training / Demo') demoAdopted += 1;
    });
    return {
      total: filteredRecords.length,
      totalArea,
      uniqueFarmers: uniqueFarmers.size,
      demoAdopted,
    };
  }, [filteredRecords]);

  const handleExport = () => {
    const rows = filteredRecords.map((r, idx) => {
      const fd = (r.formData || {}) as Partial<MixedIntercroppingFormData>;
      return {
        'Sr. No.': idx + 1,
        Theme: r.theme || CRA_THEME_LABEL,
        'Related Form': MIXED_INTERCROPPING_FORM_LABEL,
        Organization: r.organizationName || '',
        Project: r.projectName || '',
        State: r.stateName || '',
        District: r.districtName || '',
        Block: r.blockName || '',
        'Gram Panchayat': r.gramPanchayat || '',
        Village: r.villageName || r.village || '',
        'Unique ID': r.uniqueId || '',
        'Beneficiary / Farmer Name': r.nameOfFarmer || '',
        'Father / Husband Name': r.fatherHusbandName || '',
        'Aadhaar Number': fd.aadhaarNo || '',
        'Mobile Number': fd.mobileNo || '',
        'Khasra / Survey Number': fd.khasraNumber || '',
        'Total Rakba (ha)': fd.totalRakbaHa ?? 0,
        'Cultivable Area (ha)': fd.cultivableAreaHa ?? 0,
        'Soil Type': Array.isArray(fd.soilTypes) ? fd.soilTypes.join(', ') : '',
        Year: r.year || '',
        Season: r.season || '',
        'Sowing Date': fd.sowingDate || '',
        'Primary / Main Crop': formatCropValue(fd.primaryCrop || '', fd.primaryCropOther),
        'Companion / Inter-mixed Crop(s)': formatCompanionCrops(
          fd.companionCrops || [],
          fd.companionCropsOther
        ),
        'Seed Variety Used': fd.seedVarietyUsed || '',
        'Cropping Pattern / Layout':
          fd.croppingPattern === 'Other' && fd.croppingPatternOther
            ? `Other (${fd.croppingPatternOther})`
            : fd.croppingPattern || '',
        'Area Under Mixed/Inter Cropping (ha)': fd.areaUnderMixedCroppingHa ?? r.unit1Value ?? 0,
        'Irrigation Source': Array.isArray(fd.irrigationSources)
          ? fd.irrigationSources.join(', ')
          : '',
        'Adoption Source / Reason': fd.adoptionSource || '',
        'Cost Category': r.costCategoryName || '',
        'Cost Centre': r.costCentreName || '',
        Remarks: fd.remarks || r.remark || '',
      };
    });
    onExportCSV(rows, 'CRA_Mixed_and_Intercropping');
  };

  const seasonCropOptions = MIXED_INTERCROPPING_CROPS_MAP[season];
  const disabledCompanionOptions = useMemo(() => {
    if (primaryCrop === 'Fallow') {
      return seasonCropOptions.filter((c) => c !== 'Fallow');
    }
    if (primaryCrop && primaryCrop !== 'Fallow') {
      return ['Fallow'];
    }
    return undefined;
  }, [primaryCrop, seasonCropOptions]);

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
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId
                    ? 'Edit Mixed & Intercropping Entry'
                    : 'Mixed & Intercropping — Climate-Resilient Agriculture (CRA)'}
                </h3>
                <p className="text-[11px] text-slate-600">
                  Select Organization, Project &amp; Geographic Hierarchy and link a Beneficiary / Farmer to auto-fetch KYC, Khasra plot, Soil Type, Cultivable Area &amp; Irrigation Sources.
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

            {/* 2. Beneficiary Profile & Land Record Auto-Fetch */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                    2. Beneficiary / Farmer &amp; Land Record Auto-Fetch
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
                label="Search & Link Beneficiary / Farmer (Auto-fetches KYC, Khasra, Rakba, Soil Type & Irrigation Source)"
                required={false}
              />

              {linkedBeneficiary && matchedLandRecords.length === 0 && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>
                    No linked Land Record found in <strong>Land Records Detail</strong> for #{uniqueId}. You can enter Khasra / Survey Number, Total Rakba, Soil Type, and Irrigation Source manually below.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Unique ID */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Unique ID <span className="text-rose-500">*</span>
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
                </div>

                {/* Beneficiary / Farmer Name */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Beneficiary / Farmer Name <span className="text-rose-500">*</span>
                    </label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={farmerName}
                    readOnly={Boolean(linkedBeneficiary)}
                    onChange={(e) => setFarmerName(e.target.value)}
                    placeholder="Auto-fetched Farmer Name"
                    className={linkedBeneficiary ? autoInputCls : inputCls}
                  />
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

                {/* Khasra / Survey Number (Auto-fetch Dropdown) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Khasra / Survey Number
                      {khasraChoices.length > 1 && <span className="text-rose-500"> *</span>}
                    </label>
                    {khasraChoices.length > 0 && (
                      <span className="text-[10px] font-semibold text-emerald-700">
                        {khasraChoices.length > 1
                          ? `${khasraChoices.length} plots`
                          : 'Auto-fetched'}
                      </span>
                    )}
                  </div>
                  {khasraChoices.length > 0 ? (
                    <select
                      required={khasraChoices.length > 1}
                      value={selectedKhasraKey}
                      onChange={(e) => handleSelectKhasraDropdown(e.target.value)}
                      className={`${inputCls} font-mono ${
                        khasraChoices.length > 1 && !selectedKhasraKey
                          ? 'border-amber-400 bg-amber-50/40'
                          : ''
                      }`}
                    >
                      {khasraChoices.length > 1 && (
                        <option value="">
                          -- Select Khasra / Survey Number ({khasraChoices.length}) --
                        </option>
                      )}
                      {khasraChoices.map((c) => (
                        <option key={c.key} value={c.key}>
                          Khasra {c.khasra} ({c.totalLandHoldingHa.toFixed(2)} ha · Cultivable:{' '}
                          {c.cultivableAreaHa.toFixed(2)} ha)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={khasraNumber}
                      onChange={(e) => setKhasraNumber(e.target.value)}
                      placeholder="Auto-fetched / Enter Khasra No."
                      className={`${inputCls} font-mono`}
                    />
                  )}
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
                  {maxCultivableLimit > 0 && (
                    <p className="mt-0.5 text-[10px] font-semibold text-teal-800">
                      Cultivable Area: {maxCultivableLimit.toFixed(2)} ha
                    </p>
                  )}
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

            {/* 3. Season, Sowing & Mixed / Inter-Crop Composition */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                3. Season, Sowing Date &amp; Mixed / Inter-Crop Details
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>
                    Year <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Year --</option>
                    {YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>
                    Season <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={season}
                    onChange={(e) => handleSeasonChange(e.target.value as CropRotationSeason)}
                    className={inputCls}
                  >
                    {CROP_ROTATION_SEASONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Sowing Date</label>
                    <span className="text-[10px] font-medium text-slate-500">≤ Today</span>
                  </div>
                  <input
                    type="date"
                    max={todayYmd}
                    value={sowingDate}
                    onChange={(e) => setSowingDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Primary / Main Crop (Single-Select with Add Option) */}
                <div className="space-y-2">
                  <ManagedDropdown
                    fieldKey={buildScopedDropdownFieldKey(
                      'cra_mixed_intercropping.primary_crop',
                      season
                    )}
                    label={`Primary / Main Crop (${season})`}
                    value={primaryCrop}
                    onChange={handlePrimaryCropChange}
                    defaultOptions={seasonCropOptions}
                    required
                    placeholder={`-- Select Primary ${season} Crop --`}
                    accentRingClass="focus:ring-teal-500"
                  />
                  {primaryCrop === 'Other' && (
                    <input
                      type="text"
                      value={primaryCropOther}
                      onChange={(e) => setPrimaryCropOther(e.target.value)}
                      placeholder="Specify Other Primary Crop..."
                      className={inputCls}
                    />
                  )}
                </div>

                {/* Companion / Inter-mixed Crop(s) (Multi-Select with Add Option & Fallow Exclusion) */}
                <div className="space-y-2">
                  <MultiSelectDropdown
                    fieldKey={buildScopedDropdownFieldKey(
                      'cra_mixed_intercropping.companion_crops',
                      season
                    )}
                    label="Companion / Inter-mixed Crop(s)"
                    badgeText={
                      primaryCrop === 'Fallow'
                        ? 'Fallow Active (Active Crops Locked)'
                        : season
                    }
                    options={seasonCropOptions}
                    selected={companionCrops}
                    onChange={handleCompanionCropsChange}
                    required={primaryCrop !== 'Fallow'}
                    placeholder={
                      primaryCrop === 'Fallow'
                        ? 'Fallow selected — active crops locked'
                        : `-- Select Companion / Inter-mixed ${season} Crop(s) --`
                    }
                    searchPlaceholder={`Search ${season} crops...`}
                    exclusiveOption="Fallow"
                    disableOthersWhenExclusive
                    disabledOptions={disabledCompanionOptions}
                  />
                  {companionCrops.includes('Other') && (
                    <input
                      type="text"
                      value={companionCropsOther}
                      onChange={(e) => setCompanionCropsOther(e.target.value)}
                      placeholder="Specify Other Companion / Inter-mixed Crop(s)..."
                      className={inputCls}
                    />
                  )}
                </div>
              </div>

              {fallowConflictMessage && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{fallowConflictMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Seed Variety Used</label>
                  <input
                    type="text"
                    value={seedVarietyUsed}
                    onChange={(e) => setSeedVarietyUsed(e.target.value)}
                    placeholder="e.g., JS-9560 + ICPL-87119"
                    className={inputCls}
                  />
                </div>

                <div className="space-y-2">
                  <label className={labelCls}>
                    Cropping Pattern / Layout <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={croppingPattern}
                    onChange={(e) => setCroppingPattern(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Cropping Pattern --</option>
                    {CROPPING_PATTERN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {croppingPattern === 'Other' && (
                    <input
                      type="text"
                      value={croppingPatternOther}
                      onChange={(e) => setCroppingPatternOther(e.target.value)}
                      placeholder="Specify Other Cropping Pattern..."
                      className={inputCls}
                    />
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Area Under Mixed/Inter Cropping (ha) <span className="text-rose-500">*</span>
                    </label>
                    {maxCultivableLimit > 0 && (
                      <span className="text-[10px] font-semibold text-teal-700">
                        Max: {maxCultivableLimit.toFixed(2)} ha
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max={maxCultivableLimit > 0 ? maxCultivableLimit : undefined}
                    step="0.01"
                    value={areaUnderMixedCroppingHa}
                    onChange={(e) => setAreaUnderMixedCroppingHa(e.target.value)}
                    placeholder="e.g., 0.65"
                    className={`${inputCls} font-mono ${
                      areaExceedsCultivable ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500' : ''
                    }`}
                  />
                  {areaExceedsCultivable && (
                    <p className="mt-1 text-[11px] font-semibold text-rose-700">
                      Exceeds linked Cultivable Area ({maxCultivableLimit.toFixed(2)} ha).
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 4. Irrigation Source, Adoption Source & Remarks */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                4. Irrigation Source, Adoption Reason &amp; Remarks
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <MultiSelectDropdown
                  label="Irrigation Source (Multi-Select)"
                  badgeText={hasAutoIrrigation ? 'Auto-fetched from Land Record' : undefined}
                  options={[...IRRIGATION_SOURCE_OPTIONS]}
                  selected={irrigationSources}
                  onChange={setIrrigationSources}
                  placeholder="-- Auto-fetched / Select Irrigation Source(s) --"
                  searchPlaceholder="Search irrigation source..."
                />

                <div>
                  <label className={labelCls}>
                    Adoption Source / Reason <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={adoptionSource}
                    onChange={(e) => setAdoptionSource(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Adoption Source / Reason --</option>
                    {ADOPTION_SOURCE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={labelCls}>Remarks / Field Observations</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Row ratio (e.g., 4:2), spacing notes, germination or yield observations..."
                  className={inputCls}
                />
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
                disabled={submitting}
                className="px-5 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Mixed & Intercropping Entry'
                    : 'Save Mixed & Intercropping Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MIXED & INTERCROPPING REGISTER */}
      {!hideSummaryTable && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Mixed Crop Entries</span>
                <Layers className="w-4 h-4 text-teal-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {kpis.total}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Mixed / Intercrop Area</span>
                <Wheat className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
                {kpis.totalArea.toFixed(2)} <span className="text-xs font-semibold">ha</span>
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
                <span>Project Demo Adopted</span>
                <Sprout className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums">
                {kpis.demoAdopted}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-teal-600" />
                  <span>Mixed &amp; Intercropping Register</span>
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
                      placeholder="Search farmer, Khasra, crop..."
                      className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white w-56 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={seasonFilter}
                    onChange={(e) => setSeasonFilter(e.target.value)}
                    className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700"
                  >
                    <option value="ALL">All Seasons</option>
                    {CROP_ROTATION_SEASONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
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
                    <th className="py-2.5 px-3 font-bold">Year / Season</th>
                    <th className="py-2.5 px-3 font-bold">Primary &amp; Companion Crops</th>
                    <th className="py-2.5 px-3 font-bold">Pattern &amp; Area</th>
                    <th className="py-2.5 px-3 font-bold">Irrigation &amp; Adoption</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No Mixed &amp; Intercropping records yet. Submit an entry above to start tracking.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((r) => {
                      const fd = (r.formData || {}) as Partial<MixedIntercroppingFormData>;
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

                          <td className="py-2.5 px-3 align-top min-w-[150px]">
                            <div className="font-mono font-semibold text-slate-800">
                              Khasra: {fd.khasraNumber || '—'}
                            </div>
                            <div className="text-[10px] text-slate-600">
                              Rakba: {(Number(fd.totalRakbaHa ?? 0) || 0).toFixed(2)} ha
                              {Number(fd.cultivableAreaHa || 0) > 0
                                ? ` (Cult: ${Number(fd.cultivableAreaHa).toFixed(2)} ha)`
                                : ''}
                            </div>
                            {Array.isArray(fd.soilTypes) && fd.soilTypes.length > 0 && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                Soil: {fd.soilTypes.join(', ')}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{r.year}</div>
                            <span className="inline-flex mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                              {r.season}
                            </span>
                            {fd.sowingDate && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                Sown: {fd.sowingDate}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[210px] space-y-0.5">
                            <div className="text-[11px]">
                              <span className="font-semibold text-teal-700">Primary: </span>
                              <span className="font-semibold text-slate-900">
                                {formatCropValue(fd.primaryCrop || '', fd.primaryCropOther)}
                              </span>
                            </div>
                            <div className="text-[11px]">
                              <span className="font-semibold text-slate-500">Companion: </span>
                              <span className="text-slate-800">
                                {formatCompanionCrops(fd.companionCrops || [], fd.companionCropsOther)}
                              </span>
                            </div>
                            {fd.seedVarietyUsed && (
                              <div className="text-[10px] text-slate-500">
                                Variety: {fd.seedVarietyUsed}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-mono font-bold text-emerald-700">
                              {(Number(fd.areaUnderMixedCroppingHa ?? r.unit1Value ?? 0) || 0).toFixed(
                                2
                              )}{' '}
                              ha
                            </div>
                            <div className="text-[11px] text-slate-700">
                              {fd.croppingPattern === 'Other' && fd.croppingPatternOther
                                ? `Other (${fd.croppingPatternOther})`
                                : fd.croppingPattern || '—'}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[170px]">
                            <div className="text-[11px] font-semibold text-slate-800">
                              {fd.adoptionSource || '—'}
                            </div>
                            {Array.isArray(fd.irrigationSources) &&
                              fd.irrigationSources.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {fd.irrigationSources.map((src) => (
                                    <span
                                      key={src}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-100 text-[10px] font-medium"
                                    >
                                      <Droplets className="w-2.5 h-2.5" />
                                      {src}
                                    </span>
                                  ))}
                                </div>
                              )}
                            {(r.costCategoryName || r.costCentreName) && (
                              <div className="mt-1 inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-100 text-[10px] font-medium text-indigo-800">
                                <span>{r.costCategoryName || 'Cost'}</span>
                                {r.costCentreName && <span>→ {r.costCentreName}</span>}
                              </div>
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
          const fd = (viewingRecord.formData || {}) as Partial<MixedIntercroppingFormData>;
          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-5 py-3.5 bg-teal-50 border-b border-teal-200 flex items-center justify-between shrink-0">
                  <h4 className="text-sm font-bold text-slate-900">
                    Mixed &amp; Intercropping — {viewingRecord.nameOfFarmer} (#{viewingRecord.uniqueId})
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
                      ['Unique ID', viewingRecord.uniqueId || '—'],
                      ['Farmer Name', viewingRecord.nameOfFarmer || '—'],
                      ['Father / Husband Name', viewingRecord.fatherHusbandName || '—'],
                      ['Aadhaar Number', fd.aadhaarNo || '—'],
                      ['Mobile Number', fd.mobileNo || '—'],
                      ['Khasra / Survey No.', fd.khasraNumber || '—'],
                      ['Total Rakba (ha)', `${(Number(fd.totalRakbaHa ?? 0) || 0).toFixed(2)} ha`],
                      [
                        'Cultivable Area (ha)',
                        Number(fd.cultivableAreaHa || 0) > 0
                          ? `${Number(fd.cultivableAreaHa).toFixed(2)} ha`
                          : '—',
                      ],
                      [
                        'Soil Type',
                        Array.isArray(fd.soilTypes) && fd.soilTypes.length > 0
                          ? fd.soilTypes.join(', ')
                          : '—',
                      ],
                      ['Year', viewingRecord.year || '—'],
                      ['Season', viewingRecord.season || '—'],
                      ['Sowing Date', fd.sowingDate || '—'],
                      ['Seed Variety Used', fd.seedVarietyUsed || '—'],
                      [
                        'Cropping Pattern / Layout',
                        fd.croppingPattern === 'Other' && fd.croppingPatternOther
                          ? `Other (${fd.croppingPatternOther})`
                          : fd.croppingPattern || '—',
                      ],
                      [
                        'Area Under Mixed/Inter Cropping (ha)',
                        `${(Number(fd.areaUnderMixedCroppingHa ?? viewingRecord.unit1Value ?? 0) || 0).toFixed(2)} ha`,
                      ],
                      ['Adoption Source / Reason', fd.adoptionSource || '—'],
                      ['Cost Category', viewingRecord.costCategoryName || '—'],
                      ['Cost Centre', viewingRecord.costCentreName || '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                        <div className="text-[10px] font-bold uppercase text-slate-500">{k}</div>
                        <div className="mt-0.5 font-semibold text-slate-900 break-words">{v}</div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-teal-50/50 border border-teal-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Primary / Main Crop
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {formatCropValue(fd.primaryCrop || '', fd.primaryCropOther)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-teal-50/50 border border-teal-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Companion / Inter-mixed Crop(s)
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {formatCompanionCrops(fd.companionCrops || [], fd.companionCropsOther)}
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Irrigation Source(s)
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {Array.isArray(fd.irrigationSources) && fd.irrigationSources.length > 0
                        ? fd.irrigationSources.join(', ')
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
    </div>
  );
}
