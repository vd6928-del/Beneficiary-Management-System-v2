/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Beneficiary,
  Form1CRAActivity,
  LandRecord,
  OrganicCropUsageRow,
  OrganicFertilizersFormulationsFormData,
  OrganicQuantityUnit,
  OrganicReportingPeriodType,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { sameGeo } from '../lib/geoHierarchy';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import {
  buildScopedDropdownFieldKey,
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
  YEAR_OPTIONS,
} from './FormFieldControls';
import {
  ALL_ORGANIC_CROPS,
  CRA_THEME_LABEL,
  CropRotationSeason,
  ORGANIC_CROPS_MAP,
  ORGANIC_FERTILIZER_OPTIONS,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
  ORGANIC_FERTILIZERS_NOTE,
  ORGANIC_FORMULATION_OPTIONS,
  ORGANIC_FORMULATIONS_NOTE,
  ORGANIC_MONTH_OPTIONS,
  ORGANIC_QUANTITY_UNITS,
  ORGANIC_QUARTER_OPTIONS,
  ORGANIC_REPORTING_PERIODS,
} from '../data/dynamicFormConsole';
import MultiSelectDropdown from './MultiSelectDropdown';
import {
  AlertTriangle,
  Calendar,
  Download,
  Edit2,
  Eye,
  Filter,
  FlaskConical,
  Info,
  Layers,
  Leaf,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

interface OrganicFertilizersFormulationsFormProps {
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
}

interface KhasraDropdownItem {
  key: string;
  landRecordId: string;
  khasra: string;
  totalLandHoldingHa: number;
}

interface EditableCropUsageRow {
  cropName: string;
  inputName: string;
  quantityUsed: string;
  unit: OrganicQuantityUnit;
  coveredAreaHa: string;
}

function getDefaultCurrentYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const fyStart = now.getMonth() >= 3 ? y : y - 1;
  const candidate = `${fyStart}-${String(fyStart + 1).slice(-2)}`;
  return YEAR_OPTIONS.includes(candidate) ? candidate : YEAR_OPTIONS[0];
}

export function isOrganicFertilizersFormulationsActivity(act: Form1CRAActivity): boolean {
  const fd = act.formData as Partial<OrganicFertilizersFormulationsFormData> | undefined;
  return (
    fd?.relatedFormKey === ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY ||
    act.activityName === ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL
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
      });
    });
  });
  return items;
}

function formatCropsLabel(crops: string[], cropsOther?: string): string {
  if (!Array.isArray(crops) || crops.length === 0) return '—';
  return crops
    .map((c) => (c === 'Other' && cropsOther?.trim() ? `Other (${cropsOther.trim()})` : c))
    .join(', ');
}

function summarizeUsages(usages: OrganicCropUsageRow[] | undefined): string {
  if (!Array.isArray(usages) || usages.length === 0) return '—';
  return usages
    .map((u) => {
      const inputPart = u.inputName ? ` — ${u.inputName}` : '';
      return `${u.cropName}${inputPart}: ${u.quantityUsed} ${u.unit} (${u.coveredAreaHa} ha)`;
    })
    .join('; ');
}

function syncEditableUsageRows(
  selectedCrops: string[],
  selectedInputs: string[],
  prevRows: EditableCropUsageRow[],
  defaultUnit: OrganicQuantityUnit
): EditableCropUsageRow[] {
  if (selectedCrops.length === 0 || selectedInputs.length === 0) {
    return [];
  }
  const byPair = new Map<string, EditableCropUsageRow>();
  const legacyByCrop = new Map<string, EditableCropUsageRow>();
  for (const row of prevRows) {
    const cleanInput = (row.inputName || '').trim();
    if (cleanInput) {
      byPair.set(`${row.cropName.toLowerCase()}::${cleanInput.toLowerCase()}`, row);
    } else if (!legacyByCrop.has(row.cropName.toLowerCase())) {
      legacyByCrop.set(row.cropName.toLowerCase(), row);
    }
  }

  const out: EditableCropUsageRow[] = [];
  for (const crop of selectedCrops) {
    selectedInputs.forEach((inputName, idx) => {
      const key = `${crop.toLowerCase()}::${inputName.toLowerCase()}`;
      const existing = byPair.get(key);
      if (existing) {
        out.push(existing);
        return;
      }
      const legacy = idx === 0 ? legacyByCrop.get(crop.toLowerCase()) : undefined;
      if (legacy) {
        out.push({
          ...legacy,
          inputName,
        });
        return;
      }
      out.push({
        cropName: crop,
        inputName,
        quantityUsed: '',
        unit: defaultUnit,
        coveredAreaHa: '',
      });
    });
  }
  return out;
}

function parseUsageRowsForPayload(rows: EditableCropUsageRow[]): {
  cleaned: OrganicCropUsageRow[];
  totalQuintal: number;
  totalLiter: number;
  totalCoveredAreaHa: number;
} {
  let totalQuintal = 0;
  let totalLiter = 0;
  let totalCoveredAreaHa = 0;

  const cleaned: OrganicCropUsageRow[] = rows.map((row) => {
    const qtyRaw = Number(row.quantityUsed);
    const areaRaw = Number(row.coveredAreaHa);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw * 1000) / 1000 : 0;
    const area = Number.isFinite(areaRaw) && areaRaw > 0 ? Math.round(areaRaw * 10000) / 10000 : 0;
    if (row.unit === 'Liter') totalLiter += qty;
    else totalQuintal += qty;
    totalCoveredAreaHa += area;
    return {
      cropName: row.cropName,
      inputName: row.inputName,
      quantityUsed: qty,
      unit: row.unit,
      coveredAreaHa: area,
    };
  });

  return {
    cleaned,
    totalQuintal: Math.round(totalQuintal * 1000) / 1000,
    totalLiter: Math.round(totalLiter * 1000) / 1000,
    totalCoveredAreaHa: Math.round(totalCoveredAreaHa * 10000) / 10000,
  };
}

export default function OrganicFertilizersFormulationsForm({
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
}: OrganicFertilizersFormulationsFormProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Inner Tab State: Tab 1 (Fertilizers) vs Tab 2 (Formulations)
  const [activeInnerTab, setActiveInnerTab] = useState<'fertilizers' | 'formulations'>(
    'fertilizers'
  );

  // Beneficiary / Farmer auto-fetch fields
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [familyUniqueId, setFamilyUniqueId] = useState('');
  const [memberUniqueId, setMemberUniqueId] = useState('');
  const [uniqueId, setUniqueId] = useState('');
  const [farmerName, setFarmerName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [beneficiaryHasAadhaar, setBeneficiaryHasAadhaar] = useState(false);
  const [beneficiaryHasMobile, setBeneficiaryHasMobile] = useState(false);

  // Optional Land Record & Khasra auto-fetch fields
  const [selectedLandRecordId, setSelectedLandRecordId] = useState('');
  const [selectedKhasraKey, setSelectedKhasraKey] = useState('');
  const [khasraNumber, setKhasraNumber] = useState('');
  const [totalRakbaHa, setTotalRakbaHa] = useState('');
  const [hasAutoRakba, setHasAutoRakba] = useState(false);

  // Year, Reporting Period & Crops
  const [year, setYear] = useState<string>(() => getDefaultCurrentYear());
  const [reportingPeriod, setReportingPeriod] =
    useState<OrganicReportingPeriodType>('Seasonally');
  const [reportingMonth, setReportingMonth] = useState<string>(ORGANIC_MONTH_OPTIONS[0]);
  const [reportingQuarter, setReportingQuarter] = useState<string>(ORGANIC_QUARTER_OPTIONS[0]);
  const [seasonalChoice, setSeasonalChoice] = useState<CropRotationSeason>('Kharif');
  const [periodCropSeasonToggle, setPeriodCropSeasonToggle] = useState<
    CropRotationSeason | ''
  >('');
  const [cropsSelected, setCropsSelected] = useState<string[]>([]);
  const [cropsOther, setCropsOther] = useState('');

  // Tab 1: Use of Organic Fertilizers
  const [organicFertilizers, setOrganicFertilizers] = useState<string[]>([]);
  const [fertilizerCropUsages, setFertilizerCropUsages] = useState<EditableCropUsageRow[]>([]);

  // Tab 2: Use of Organic Formulations
  const [organicFormulations, setOrganicFormulations] = useState<string[]>([]);
  const [formulationCropUsages, setFormulationCropUsages] = useState<EditableCropUsageRow[]>([]);

  // Remarks
  const [remarks, setRemarks] = useState('');

  // Register Filters & View Modal
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [inputTypeFilter, setInputTypeFilter] = useState<'ALL' | 'FERTILIZER' | 'FORMULATION'>(
    'ALL'
  );
  const [viewingRecord, setViewingRecord] = useState<Form1CRAActivity | null>(null);

  useEffect(() => {
    if (!editingId) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingId, resolveGeoSelection]);

  // Synchronize per-crop & per-fertilizer/formulation Quantity/Covered Area tables
  useEffect(() => {
    setFertilizerCropUsages((prev) =>
      syncEditableUsageRows(cropsSelected, organicFertilizers, prev, 'Quintal')
    );
  }, [cropsSelected, organicFertilizers]);

  useEffect(() => {
    setFormulationCropUsages((prev) =>
      syncEditableUsageRows(cropsSelected, organicFormulations, prev, 'Liter')
    );
  }, [cropsSelected, organicFormulations]);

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
      setHasAutoRakba(false);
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
    setFamilyUniqueId(resolveBeneficiaryFamilyUniqueId(b));
    setMemberUniqueId((b.memberUniqueId || b.uniqueId || '').trim());
    setUniqueId((b.uniqueId || '').trim());
    setFarmerName((b.name || '').trim());
    setFatherHusbandName((b.fatherHusbandName || primaryLand?.fatherHusbandName || '').trim());
    setGender(b.gender || 'Male');

    const benAadhaar = (b.aadhaarNo || '').trim();
    const benMobile = (b.mobileNo || '').trim();
    setAadhaarNo(benAadhaar);
    setMobileNo(benMobile);
    setBeneficiaryHasAadhaar(Boolean(benAadhaar));
    setBeneficiaryHasMobile(Boolean(benMobile));

    // Khasra & Total Rakba are optional; auto-fetch if single record exists, otherwise let user choose optionally
    if (farmerKhasras.length === 1) {
      const only = farmerKhasras[0];
      const lr = farmerLands.find((item) => item.id === only.landRecordId) || null;
      applyLandRecordItem(lr, only.khasra, only.key);
    } else if (farmerLands.length === 1 && primaryLand) {
      applyLandRecordItem(primaryLand, primaryLand.khasraNumber || '', '');
    } else {
      applyLandRecordItem(null, '', '');
    }
  };

  const clearLinkedBeneficiary = () => {
    setSelectedBeneficiaryId('');
    setFamilyUniqueId('');
    setMemberUniqueId('');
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
    setReportingPeriod('Seasonally');
    setReportingMonth(ORGANIC_MONTH_OPTIONS[0]);
    setReportingQuarter(ORGANIC_QUARTER_OPTIONS[0]);
    setSeasonalChoice('Kharif');
    setPeriodCropSeasonToggle('');
    setCropsSelected([]);
    setCropsOther('');
    setOrganicFertilizers([]);
    setFertilizerCropUsages([]);
    setOrganicFormulations([]);
    setFormulationCropUsages([]);
    setRemarks('');
    setActiveInnerTab('fertilizers');
    setFormError(null);
    if (!keepGeo) {
      setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    }
    onClearExternalEdit?.();
  };

  const handleStartEdit = (rec: Form1CRAActivity) => {
    const fd = (rec.formData || {}) as Partial<OrganicFertilizersFormulationsFormData>;
    const matchedBen = beneficiaryByUniqueId.get((rec.uniqueId || '').trim().toLowerCase()) || null;
    const farmerLands = findLandRecordsForFarmer(matchedBen, rec.uniqueId);
    const farmerKhasras = buildKhasraDropdownItems(farmerLands);

    setEditingId(rec.id);
    setFormError(null);
    setSelectedBeneficiaryId(matchedBen?.id || '');
    setFamilyUniqueId(
      fd.familyUniqueId ||
        (matchedBen ? resolveBeneficiaryFamilyUniqueId(matchedBen) : '')
    );
    setMemberUniqueId(
      fd.memberUniqueId || matchedBen?.memberUniqueId || rec.uniqueId || ''
    );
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

    setYear(rec.year || getDefaultCurrentYear());

    const repPeriod: OrganicReportingPeriodType =
      fd.reportingPeriod === 'Monthly' ||
      fd.reportingPeriod === 'Quarterly' ||
      fd.reportingPeriod === 'Seasonally'
        ? fd.reportingPeriod
        : 'Seasonally';
    setReportingPeriod(repPeriod);
    setReportingMonth(fd.reportingMonth || ORGANIC_MONTH_OPTIONS[0]);
    setReportingQuarter(fd.reportingQuarter || ORGANIC_QUARTER_OPTIONS[0]);

    const resolvedSeason: CropRotationSeason =
      fd.cropSeasonFilter === 'Rabi' || rec.season === 'Rabi'
        ? 'Rabi'
        : fd.cropSeasonFilter === 'Zayad' ||
            rec.season === 'Zayad' ||
            rec.season === 'Zaid'
          ? 'Zayad'
          : 'Kharif';
    setSeasonalChoice(resolvedSeason);
    setPeriodCropSeasonToggle(
      repPeriod !== 'Seasonally' && fd.cropSeasonFilter ? fd.cropSeasonFilter : ''
    );

    const nextCrops = Array.isArray(fd.cropsSelected) ? fd.cropsSelected : [];
    setCropsSelected(nextCrops);
    setCropsOther(fd.cropsOther || '');

    const fertList = Array.isArray(fd.organicFertilizers) ? fd.organicFertilizers : [];
    const formList = Array.isArray(fd.organicFormulations) ? fd.organicFormulations : [];
    setOrganicFertilizers(fertList);
    setOrganicFormulations(formList);

    const toEditable = (
      rawRows: OrganicCropUsageRow[] | undefined,
      selectedInputs: string[],
      defaultUnit: OrganicQuantityUnit
    ): EditableCropUsageRow[] => {
      const existingRows: EditableCropUsageRow[] = Array.isArray(rawRows)
        ? rawRows.map((r) => ({
            cropName: r.cropName,
            inputName: r.inputName || '',
            quantityUsed: r.quantityUsed ? String(r.quantityUsed) : '',
            unit: r.unit === 'Liter' || r.unit === 'Quintal' ? r.unit : defaultUnit,
            coveredAreaHa: r.coveredAreaHa ? String(r.coveredAreaHa) : '',
          }))
        : [];
      return syncEditableUsageRows(nextCrops, selectedInputs, existingRows, defaultUnit);
    };

    setFertilizerCropUsages(toEditable(fd.fertilizerCropUsages, fertList, 'Quintal'));
    setFormulationCropUsages(toEditable(fd.formulationCropUsages, formList, 'Liter'));

    if (fertList.length === 0 && formList.length > 0) {
      setActiveInnerTab('formulations');
    } else {
      setActiveInnerTab('fertilizers');
    }

    setRemarks(fd.remarks || rec.remark || '');

    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (
      externalEditRecord &&
      isOrganicFertilizersFormulationsActivity(externalEditRecord)
    ) {
      handleStartEdit(externalEditRecord);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  // Active crop list & scoped fieldKey for "+ Add Option"
  const activeCropSeason: CropRotationSeason | 'ALL' =
    reportingPeriod === 'Seasonally'
      ? seasonalChoice
      : periodCropSeasonToggle || 'ALL';

  const activeCropOptions = useMemo(() => {
    if (activeCropSeason === 'ALL') return ALL_ORGANIC_CROPS;
    return ORGANIC_CROPS_MAP[activeCropSeason];
  }, [activeCropSeason]);

  const activeCropFieldKey = useMemo(
    () => buildScopedDropdownFieldKey('cra_organic.crops', activeCropSeason),
    [activeCropSeason]
  );

  // Live totals per tab
  const fertSummary = useMemo(
    () => parseUsageRowsForPayload(fertilizerCropUsages),
    [fertilizerCropUsages]
  );
  const formSummary = useMemo(
    () => parseUsageRowsForPayload(formulationCropUsages),
    [formulationCropUsages]
  );

  const handleUpdateCropUsage = (
    target: 'fertilizers' | 'formulations',
    cropName: string,
    inputName: string,
    patch: Partial<EditableCropUsageRow>
  ) => {
    const updater = (prev: EditableCropUsageRow[]) =>
      prev.map((row) =>
        row.cropName.toLowerCase() === cropName.toLowerCase() &&
        row.inputName.toLowerCase() === inputName.toLowerCase()
          ? { ...row, ...patch }
          : row
      );
    if (target === 'fertilizers') {
      setFertilizerCropUsages(updater);
    } else {
      setFormulationCropUsages(updater);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const missingGeoFields: string[] = [];
    if (!geo.organizationId?.trim()) missingGeoFields.push('Organization');
    if (!geo.projectId?.trim()) missingGeoFields.push('Project Name');
    if (!geo.stateName?.trim()) missingGeoFields.push('State');
    if (!geo.districtName?.trim()) missingGeoFields.push('District');
    if (!geo.tehsilName?.trim()) missingGeoFields.push('Tehsil');
    if (!geo.blockName?.trim()) missingGeoFields.push('Block');
    if (!geo.clusterName?.trim()) missingGeoFields.push('Cluster');
    if (!geo.gramPanchayat?.trim()) missingGeoFields.push('Gram Panchayat');
    if (!geo.villageName?.trim()) missingGeoFields.push('Village');
    if (missingGeoFields.length > 0) {
      setFormError(
        `Please select all required Organizations, Projects & Geographic Hierarchy fields: ${missingGeoFields.join(', ')}.`
      );
      return;
    }
    if (!uniqueId.trim() && !farmerName.trim()) {
      setFormError(
        'Please select a Beneficiary / Farmer to auto-fetch Family ID, Member ID, and Farmer profile.'
      );
      return;
    }
    if (!year) {
      setFormError('Please select Year.');
      return;
    }

    const reportingPeriodDetail =
      reportingPeriod === 'Monthly'
        ? reportingMonth
        : reportingPeriod === 'Quarterly'
          ? reportingQuarter
          : seasonalChoice;

    if (!reportingPeriodDetail.trim()) {
      setFormError('Please select a Month, Quarter, or Season for the reporting period.');
      return;
    }

    if (cropsSelected.length === 0) {
      setFormError('Please select at least one Crop Name.');
      return;
    }

    const hasFert = organicFertilizers.length > 0;
    const hasForm = organicFormulations.length > 0;
    if (!hasFert && !hasForm) {
      setFormError(
        'Please fill at least one tab: select Organic Fertilizers (Tab 1) or Organic Formulations (Tab 2).'
      );
      return;
    }

    const parsedRakba = totalRakbaHa.trim() ? Number(totalRakbaHa) : 0;
    const existing = editingId ? activities.find((a) => a.id === editingId) : null;
    const effectiveSeasonFilter =
      reportingPeriod === 'Seasonally'
        ? seasonalChoice
        : periodCropSeasonToggle || '';

    const formData: OrganicFertilizersFormulationsFormData = {
      relatedFormKey: ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY,
      familyUniqueId: familyUniqueId.trim(),
      memberUniqueId: memberUniqueId.trim() || uniqueId.trim(),
      landRecordId: selectedLandRecordId || undefined,
      aadhaarNo: aadhaarNo.trim(),
      mobileNo: mobileNo.trim(),
      khasraNumber: khasraNumber.trim(),
      totalRakbaHa:
        Number.isFinite(parsedRakba) && parsedRakba > 0
          ? Number(parsedRakba.toFixed(4))
          : 0,
      reportingPeriod,
      reportingMonth: reportingPeriod === 'Monthly' ? reportingMonth : '',
      reportingQuarter: reportingPeriod === 'Quarterly' ? reportingQuarter : '',
      reportingPeriodDetail,
      cropSeasonFilter: effectiveSeasonFilter,
      cropsSelected: [...cropsSelected],
      cropsOther: cropsSelected.includes('Other') ? cropsOther.trim() : '',
      fertilizersTabEnabled: hasFert,
      organicFertilizers: [...organicFertilizers],
      fertilizerCropUsages: hasFert ? fertSummary.cleaned : [],
      fertilizerTotalQuintal: hasFert ? fertSummary.totalQuintal : 0,
      fertilizerTotalLiter: hasFert ? fertSummary.totalLiter : 0,
      fertilizerTotalCoveredAreaHa: hasFert ? fertSummary.totalCoveredAreaHa : 0,
      formulationsTabEnabled: hasForm,
      organicFormulations: [...organicFormulations],
      formulationCropUsages: hasForm ? formSummary.cleaned : [],
      formulationTotalQuintal: hasForm ? formSummary.totalQuintal : 0,
      formulationTotalLiter: hasForm ? formSummary.totalLiter : 0,
      formulationTotalCoveredAreaHa: hasForm ? formSummary.totalCoveredAreaHa : 0,
      remarks: remarks.trim(),
    };

    const combinedMaxAreaHa = Math.max(
      hasFert ? fertSummary.totalCoveredAreaHa : 0,
      hasForm ? formSummary.totalCoveredAreaHa : 0
    );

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
      season: effectiveSeasonFilter || reportingPeriodDetail || 'Whole Year',
      theme: CRA_THEME_LABEL,
      activityName: ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
      unit1Name: 'Covered Area (ha)',
      unit1Value: combinedMaxAreaHa,
      unit2Name: hasFert ? 'Fertilizers Count' : 'Formulations Count',
      unit2Value: hasFert ? organicFertilizers.length : organicFormulations.length,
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
      setFormError(
        err?.message ||
          'Unable to save Use of Organic Fertilizers & Organic Formulations record right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const organicRecords = useMemo(
    () => activities.filter(isOrganicFertilizersFormulationsActivity),
    [activities]
  );

  const distinctYears = useMemo(
    () =>
      Array.from(
        new Set<string>(organicRecords.map((r) => String(r.year || '').trim()).filter(Boolean))
      ).sort((a, b) => b.localeCompare(a)),
    [organicRecords]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return organicRecords.filter((r) => {
      const fd = (r.formData || {}) as Partial<OrganicFertilizersFormulationsFormData>;
      if (periodFilter !== 'ALL' && fd.reportingPeriod !== periodFilter) return false;
      if (yearFilter !== 'ALL' && r.year !== yearFilter) return false;
      if (inputTypeFilter === 'FERTILIZER' && !(fd.organicFertilizers || []).length) {
        return false;
      }
      if (inputTypeFilter === 'FORMULATION' && !(fd.organicFormulations || []).length) {
        return false;
      }
      if (!q) return true;
      return [
        fd.familyUniqueId,
        fd.memberUniqueId,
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
        fd.reportingPeriod,
        fd.reportingPeriodDetail,
        fd.cropSeasonFilter,
        fd.aadhaarNo,
        fd.mobileNo,
        fd.khasraNumber,
        ...(fd.cropsSelected || []),
        ...(fd.organicFertilizers || []),
        ...(fd.organicFormulations || []),
        r.costCategoryName,
        r.costCentreName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [organicRecords, searchQuery, periodFilter, yearFilter, inputTypeFilter]);

  const kpis = useMemo(() => {
    let fertEntries = 0;
    let formEntries = 0;
    let totalArea = 0;
    const uniqueFarmers = new Set<string>();

    filteredRecords.forEach((r) => {
      const fd = (r.formData || {}) as Partial<OrganicFertilizersFormulationsFormData>;
      if ((fd.organicFertilizers || []).length > 0) fertEntries += 1;
      if ((fd.organicFormulations || []).length > 0) formEntries += 1;
      totalArea += Math.max(
        Number(fd.fertilizerTotalCoveredAreaHa || 0),
        Number(fd.formulationTotalCoveredAreaHa || 0),
        Number(r.unit1Value || 0)
      );
      if (r.uniqueId || r.nameOfFarmer) {
        uniqueFarmers.add((r.uniqueId || r.nameOfFarmer).trim().toLowerCase());
      }
    });

    return {
      total: filteredRecords.length,
      fertEntries,
      formEntries,
      totalArea,
      uniqueFarmers: uniqueFarmers.size,
    };
  }, [filteredRecords]);

  const handleExport = () => {
    const rows = filteredRecords.map((r, idx) => {
      const fd = (r.formData || {}) as Partial<OrganicFertilizersFormulationsFormData>;
      return {
        'Sr. No.': idx + 1,
        Theme: r.theme || CRA_THEME_LABEL,
        'Related Form': ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
        Organization: r.organizationName || '',
        Project: r.projectName || '',
        State: r.stateName || '',
        District: r.districtName || '',
        Block: r.blockName || '',
        'Gram Panchayat': r.gramPanchayat || '',
        Village: r.villageName || r.village || '',
        'Family Unique ID': fd.familyUniqueId || '',
        'Member Unique ID': fd.memberUniqueId || r.uniqueId || '',
        'Beneficiary / Farmer Name': r.nameOfFarmer || '',
        'Father / Husband Name': r.fatherHusbandName || '',
        Gender: r.gender || '',
        'Aadhaar Number': fd.aadhaarNo || '',
        'Mobile Number': fd.mobileNo || '',
        'Khasra / Survey Number': fd.khasraNumber || '',
        'Total Rakba (ha)': fd.totalRakbaHa ?? 0,
        Year: r.year || '',
        'Reporting Period': fd.reportingPeriod || '',
        'Period Detail (Month/Quarter/Season)': fd.reportingPeriodDetail || '',
        'Crop Season Filter': fd.cropSeasonFilter || '',
        'Crop Name(s)': formatCropsLabel(fd.cropsSelected || [], fd.cropsOther),
        'Tab 1: Organic Fertilizers': (fd.organicFertilizers || []).join(', '),
        'Fertilizer Crop-wise Usage': summarizeUsages(fd.fertilizerCropUsages),
        'Fertilizer Total Quintal': fd.fertilizerTotalQuintal ?? 0,
        'Fertilizer Total Liter': fd.fertilizerTotalLiter ?? 0,
        'Fertilizer Covered Area (ha)': fd.fertilizerTotalCoveredAreaHa ?? 0,
        'Tab 2: Organic Formulations': (fd.organicFormulations || []).join(', '),
        'Formulation Crop-wise Usage': summarizeUsages(fd.formulationCropUsages),
        'Formulation Total Quintal': fd.formulationTotalQuintal ?? 0,
        'Formulation Total Liter': fd.formulationTotalLiter ?? 0,
        'Formulation Covered Area (ha)': fd.formulationTotalCoveredAreaHa ?? 0,
        Remarks: fd.remarks || r.remark || '',
      };
    });
    onExportCSV(rows, 'CRA_Organic_Fertilizers_and_Formulations');
  };

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500';
  const readOnlyCls =
    'w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 font-medium cursor-not-allowed';

  return (
    <div className="space-y-6">
      {!hideEntryForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-emerald-200/80 shadow-sm overflow-hidden"
        >
          {/* Form Banner */}
          <div className="px-6 py-4 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-amber-50/50 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                <Leaf className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    {ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL}
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    {CRA_THEME_LABEL}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Two-tab CRA nutrient & bio-formulation tracking linked to Beneficiary Master &
                  optional Land Khasra records.
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={() => resetForm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-100 text-amber-900 hover:bg-amber-200 transition"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Editing</span>
              </button>
            )}
          </div>

          <div className="p-6 space-y-6">
            {formError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="font-medium">{formError}</span>
              </div>
            )}

            {/* Section 1: Organization, Project & Geographic Hierarchy */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  1. Organizations, Projects & Geographic Hierarchy{' '}
                  <span className="text-red-500">*</span>
                </span>
              </h4>
              <ProjectGeoLinkSelector
                value={geo}
                onChange={(next) => {
                  setGeo(next);
                  if (
                    linkedBeneficiary &&
                    next.villageName &&
                    !sameGeo(
                      linkedBeneficiary.village || linkedBeneficiary.villageName,
                      next.villageName
                    )
                  ) {
                    clearLinkedBeneficiary();
                  }
                }}
                showVillage
                showGramPanchayat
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

            {/* Section 2: Beneficiary & Land Auto-Fetch */}
            <div className="pt-2 border-t border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>2. Farmer / Beneficiary & Optional Land Auto-Fetch</span>
              </h4>

              <div className="mb-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quick Select Farmer from Scoped Beneficiary Master (
                  {scopedBeneficiariesForDropdown.length})
                </label>
                <select
                  value={selectedBeneficiaryId}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (!id) {
                      clearLinkedBeneficiary();
                      return;
                    }
                    const chosen = beneficiaryById.get(id);
                    if (chosen) handleSelectBeneficiary(chosen);
                  }}
                  className={inputCls}
                >
                  <option value="">
                    -- Select Farmer / Beneficiary ({scopedBeneficiariesForDropdown.length}{' '}
                    available in scope) --
                  </option>
                  {scopedBeneficiariesForDropdown.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.memberUniqueId || b.uniqueId} · Fam:{' '}
                      {resolveBeneficiaryFamilyUniqueId(b)} ·{' '}
                      {b.villageName || b.village})
                    </option>
                  ))}
                </select>
              </div>

              <BeneficiarySearchSelect
                beneficiaries={beneficiaries}
                onSelect={handleSelectBeneficiary}
                onClear={clearLinkedBeneficiary}
                selectedUniqueId={uniqueId}
                selectedName={farmerName}
                geoFilter={{
                  organizationId: geo.organizationId,
                  projectId: geo.projectId,
                  stateName: geo.stateName,
                  districtName: geo.districtName,
                  tehsilName: geo.tehsilName,
                  blockName: geo.blockName,
                  clusterName: geo.clusterName,
                  gramPanchayat: geo.gramPanchayat,
                  villageName: geo.villageName,
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Family Unique ID <span className="text-emerald-600">(Auto-fetch)</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={familyUniqueId}
                    placeholder="Auto-fetched on selection"
                    className={readOnlyCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Member Unique ID <span className="text-emerald-600">(Auto-fetch)</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={memberUniqueId || uniqueId}
                    placeholder="Auto-fetched on selection"
                    className={readOnlyCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Beneficiary / Farmer Name{' '}
                    <span className="text-emerald-600">(Auto-fetch)</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={farmerName}
                    placeholder="Auto-fetched on selection"
                    className={readOnlyCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Father / Husband Name{' '}
                    <span className="text-emerald-600">(Auto-fetch)</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={fatherHusbandName}
                    placeholder="Auto-fetched on selection"
                    className={readOnlyCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Gender <span className="text-emerald-600">(Auto-fetch)</span>
                  </label>
                  <input type="text" readOnly value={gender} className={readOnlyCls} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Aadhaar Number{' '}
                    <span className="text-emerald-600">
                      {linkedBeneficiary ? '(Locked · Register)' : '(Auto-fetch)'}
                    </span>
                  </label>
                  <input
                    type="text"
                    readOnly={Boolean(linkedBeneficiary)}
                    value={linkedBeneficiary ? linkedBeneficiary.aadhaarNo || '' : aadhaarNo}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      setAadhaarNo(e.target.value);
                    }}
                    placeholder={
                      linkedBeneficiary ? 'Edit in Beneficiary Register only' : 'Auto-fetched'
                    }
                    className={linkedBeneficiary ? readOnlyCls : inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number{' '}
                    <span className="text-emerald-600">
                      {linkedBeneficiary ? '(Locked · Register)' : '(Auto-fetch)'}
                    </span>
                  </label>
                  <input
                    type="text"
                    readOnly={Boolean(linkedBeneficiary)}
                    value={linkedBeneficiary ? linkedBeneficiary.mobileNo || '' : mobileNo}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      setMobileNo(e.target.value);
                    }}
                    placeholder={
                      linkedBeneficiary ? 'Edit in Beneficiary Register only' : 'Auto-fetched'
                    }
                    className={linkedBeneficiary ? readOnlyCls : inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Khasra / Survey Number{' '}
                    <span className="text-slate-400 font-normal">(Auto-fetch · Optional)</span>
                  </label>
                  {khasraChoices.length > 0 ? (
                    <select
                      value={selectedKhasraKey}
                      onChange={(e) => handleSelectKhasraDropdown(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">-- Optional: Select Khasra --</option>
                      {khasraChoices.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.khasra} ({c.totalLandHoldingHa} ha)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={khasraNumber}
                      onChange={(e) => setKhasraNumber(e.target.value)}
                      placeholder="Optional (no Khasra linked)"
                      className={inputCls}
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Total Rakba (ha){' '}
                    <span className="text-slate-400 font-normal">(Auto-fetch · Optional)</span>
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    readOnly={hasAutoRakba}
                    value={totalRakbaHa}
                    onChange={(e) => setTotalRakbaHa(e.target.value)}
                    placeholder="Optional"
                    className={hasAutoRakba ? readOnlyCls : inputCls}
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Year, Reporting Period & Crops */}
            <div className="pt-2 border-t border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                <span>3. Year, Reporting Period & Crop Selection</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Year <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className={inputCls}
                    required
                  >
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reporting Period <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={reportingPeriod}
                    onChange={(e) => {
                      const next = e.target.value as OrganicReportingPeriodType;
                      setReportingPeriod(next);
                      if (next === 'Seasonally') {
                        setPeriodCropSeasonToggle('');
                      }
                    }}
                    className={inputCls}
                    required
                  >
                    {ORGANIC_REPORTING_PERIODS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                {reportingPeriod === 'Monthly' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Select Month <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={reportingMonth}
                      onChange={(e) => setReportingMonth(e.target.value)}
                      className={inputCls}
                      required
                    >
                      {ORGANIC_MONTH_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {reportingPeriod === 'Quarterly' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Select Quarter <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={reportingQuarter}
                      onChange={(e) => setReportingQuarter(e.target.value)}
                      className={inputCls}
                      required
                    >
                      {ORGANIC_QUARTER_OPTIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {reportingPeriod === 'Seasonally' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Select Season <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={seasonalChoice}
                      onChange={(e) => {
                        const nextSeason = e.target.value as CropRotationSeason;
                        setSeasonalChoice(nextSeason);
                      }}
                      className={inputCls}
                      required
                    >
                      <option value="Kharif">Kharif</option>
                      <option value="Rabi">Rabi</option>
                      <option value="Zayad">Zayad (Zaid)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Optional Season Toggle when Monthly or Quarterly is chosen */}
              {reportingPeriod !== 'Seasonally' && (
                <div className="mb-3.5 px-3.5 py-2.5 rounded-xl bg-teal-50/70 border border-teal-200/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-teal-900">
                    <Sprout className="w-4 h-4 text-teal-600 shrink-0" />
                    <span className="font-semibold">
                      Optional Crop Season Filter ({reportingPeriod} entry):
                    </span>
                    <span className="text-teal-700">
                      Pick a season to filter season-specific crops, or view all crops.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        { id: '', label: 'All Seasons' },
                        { id: 'Kharif', label: 'Kharif' },
                        { id: 'Rabi', label: 'Rabi' },
                        { id: 'Zayad', label: 'Zaid / Zayad' },
                      ] as const
                    ).map((opt) => {
                      const active = periodCropSeasonToggle === opt.id;
                      return (
                        <button
                          key={opt.id || 'all'}
                          type="button"
                          onClick={() => setPeriodCropSeasonToggle(opt.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${
                            active
                              ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                <MultiSelectDropdown
                  label="Crop Name"
                  badgeText={
                    activeCropSeason === 'ALL'
                      ? 'All Seasons'
                      : activeCropSeason === 'Zayad'
                        ? 'Zaid / Zayad Crops'
                        : `${activeCropSeason} Crops`
                  }
                  options={activeCropOptions}
                  selected={cropsSelected}
                  onChange={setCropsSelected}
                  fieldKey={activeCropFieldKey}
                  required
                  placeholder="-- Select one or more crops --"
                  searchPlaceholder="Search crops..."
                />

                {cropsSelected.includes('Other') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Specify Other Crop Name
                    </label>
                    <input
                      type="text"
                      value={cropsOther}
                      onChange={(e) => setCropsOther(e.target.value)}
                      placeholder="Enter custom crop name..."
                      className={inputCls}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Section 4: Two-Tab Entry (Tab 1: Use of Organic Fertilizers | Tab 2: Use of Organic Formulations) */}
            <div className="pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-emerald-600" />
                  <span>4. Input Details (Fill Tab 1, Tab 2, or Both)</span>
                </h4>
                <div className="flex items-center gap-2 text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded-md font-semibold border ${
                      organicFertilizers.length > 0
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200'
                    }`}
                  >
                    Tab 1 Fertilizers: {organicFertilizers.length}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md font-semibold border ${
                      organicFormulations.length > 0
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200'
                    }`}
                  >
                    Tab 2 Formulations: {organicFormulations.length}
                  </span>
                </div>
              </div>

              {/* Inner Tab Switcher */}
              <div className="flex border-b border-slate-200 gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setActiveInnerTab('fertilizers')}
                  className={`px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition inline-flex items-center gap-2 ${
                    activeInnerTab === 'fertilizers'
                      ? 'bg-emerald-50/90 text-emerald-900 border-emerald-600'
                      : 'bg-slate-50 text-slate-600 border-transparent hover:bg-slate-100'
                  }`}
                >
                  <Leaf className="w-4 h-4 text-emerald-600" />
                  <span>Tab 1: Use of Organic Fertilizers</span>
                  {organicFertilizers.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-600 text-white">
                      {organicFertilizers.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveInnerTab('formulations')}
                  className={`px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition inline-flex items-center gap-2 ${
                    activeInnerTab === 'formulations'
                      ? 'bg-amber-50/90 text-amber-900 border-amber-600'
                      : 'bg-slate-50 text-slate-600 border-transparent hover:bg-slate-100'
                  }`}
                >
                  <FlaskConical className="w-4 h-4 text-amber-600" />
                  <span>Tab 2: Use of Organic Formulations</span>
                  {organicFormulations.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-600 text-white">
                      {organicFormulations.length}
                    </span>
                  )}
                </button>
              </div>

              {/* TAB 1: USE OF ORGANIC FERTILIZERS */}
              {activeInnerTab === 'fertilizers' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/40 border border-emerald-200 space-y-4">
                  <div className="flex flex-col gap-1.5">
                    <h5 className="text-sm font-bold text-emerald-950 flex items-center gap-2">
                      <Leaf className="w-4 h-4 text-emerald-600" />
                      <span>Use of Organic Fertilizers</span>
                    </h5>
                    <p className="text-[11px] leading-relaxed text-emerald-900/90 bg-white/80 border border-emerald-200/80 rounded-lg px-3 py-2 flex items-start gap-2">
                      <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{ORGANIC_FERTILIZERS_NOTE}</span>
                    </p>
                  </div>

                  <MultiSelectDropdown
                    label="Select Organic Fertilizers"
                    options={[...ORGANIC_FERTILIZER_OPTIONS]}
                    selected={organicFertilizers}
                    onChange={setOrganicFertilizers}
                    fieldKey="cra_organic.organic_fertilizers"
                    placeholder="-- Select organic fertilizers --"
                    searchPlaceholder="Search organic fertilizers..."
                  />

                  {/* Per-Crop & Per-Fertilizer Quantity & Covered Area (ha) Table */}
                  <div className="bg-white rounded-xl border border-emerald-200/80 overflow-hidden">
                    <div className="px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-950">
                        Crop &amp; Fertilizer-Wise Quantity Used &amp; Covered Area (ha) — Organic Fertilizers
                      </span>
                      <div className="flex items-center gap-3 text-[11px] font-semibold text-emerald-800">
                        <span>Total Quintal: {fertSummary.totalQuintal}</span>
                        <span>Total Liter: {fertSummary.totalLiter}</span>
                        <span>Total Area: {fertSummary.totalCoveredAreaHa} ha</span>
                      </div>
                    </div>

                    {cropsSelected.length === 0 || organicFertilizers.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500">
                        Select at least one <strong>Crop Name</strong> above and one or more{' '}
                        <strong>Organic Fertilizers</strong> to enter Quantity Used (Quintal / Liter)
                        and Covered Area (ha) separately for each fertilizer under each crop.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5 font-semibold">#</th>
                              <th className="px-3.5 py-2.5 font-semibold">Crop &amp; Organic Fertilizer Name</th>
                              <th className="px-3.5 py-2.5 font-semibold">Quantity Used</th>
                              <th className="px-3.5 py-2.5 font-semibold">Unit (Quintal / Liter)</th>
                              <th className="px-3.5 py-2.5 font-semibold">Covered Area (ha)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {cropsSelected.map((crop, cropIdx) => {
                              const cropLabel =
                                crop === 'Other' && cropsOther.trim()
                                  ? `Other (${cropsOther.trim()})`
                                  : crop;
                              const cropRows = fertilizerCropUsages.filter(
                                (r) => r.cropName.toLowerCase() === crop.toLowerCase()
                              );
                              const cropStats = parseUsageRowsForPayload(cropRows);
                              return (
                                <React.Fragment key={crop}>
                                  <tr className="bg-emerald-50/60 border-t border-emerald-200/70">
                                    <td
                                      colSpan={5}
                                      className="px-3.5 py-2 text-xs font-bold text-emerald-950"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span>
                                          {cropIdx + 1}. Crop: {cropLabel}{' '}
                                          <span className="font-normal text-emerald-700">
                                            ({cropRows.length} fertilizer
                                            {cropRows.length === 1 ? '' : 's'})
                                          </span>
                                        </span>
                                        <span className="text-[11px] font-semibold text-emerald-800">
                                          {cropStats.totalQuintal > 0
                                            ? `${cropStats.totalQuintal} Qtl `
                                            : ''}
                                          {cropStats.totalLiter > 0
                                            ? `${cropStats.totalLiter} L `
                                            : ''}
                                          · Area: {cropStats.totalCoveredAreaHa} ha
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                  {cropRows.map((row, inputIdx) => (
                                    <tr
                                      key={`${row.cropName}::${row.inputName}`}
                                      className="hover:bg-emerald-50/20"
                                    >
                                      <td className="px-3.5 py-2 text-slate-400 font-mono pl-6">
                                        {cropIdx + 1}.{inputIdx + 1}
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <div className="font-semibold text-slate-800">
                                          {row.inputName}
                                        </div>
                                        <div className="text-[11px] text-emerald-700">
                                          for {cropLabel}
                                        </div>
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={row.quantityUsed}
                                          onChange={(e) =>
                                            handleUpdateCropUsage(
                                              'fertilizers',
                                              row.cropName,
                                              row.inputName,
                                              { quantityUsed: e.target.value }
                                            )
                                          }
                                          placeholder="0.00"
                                          className="w-28 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                        />
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <select
                                          value={row.unit}
                                          onChange={(e) =>
                                            handleUpdateCropUsage(
                                              'fertilizers',
                                              row.cropName,
                                              row.inputName,
                                              { unit: e.target.value as OrganicQuantityUnit }
                                            )
                                          }
                                          className="w-28 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                        >
                                          {ORGANIC_QUANTITY_UNITS.map((u) => (
                                            <option key={u} value={u}>
                                              {u}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <input
                                          type="number"
                                          step="0.0001"
                                          min="0"
                                          value={row.coveredAreaHa}
                                          onChange={(e) =>
                                            handleUpdateCropUsage(
                                              'fertilizers',
                                              row.cropName,
                                              row.inputName,
                                              { coveredAreaHa: e.target.value }
                                            )
                                          }
                                          placeholder="0.00 ha"
                                          className="w-32 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                        />
                                      </td>
                                    </tr>
                                  ))}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: USE OF ORGANIC FORMULATIONS */}
              {activeInnerTab === 'formulations' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/40 border border-amber-200 space-y-4">
                  <div className="flex flex-col gap-1.5">
                    <h5 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                      <FlaskConical className="w-4 h-4 text-amber-600" />
                      <span>Use of Organic Formulations</span>
                    </h5>
                    <p className="text-[11px] leading-relaxed text-amber-950/90 bg-white/80 border border-amber-200/80 rounded-lg px-3 py-2 flex items-start gap-2">
                      <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{ORGANIC_FORMULATIONS_NOTE}</span>
                    </p>
                  </div>

                  <MultiSelectDropdown
                    label="Select Organic Formulations"
                    options={[...ORGANIC_FORMULATION_OPTIONS]}
                    selected={organicFormulations}
                    onChange={setOrganicFormulations}
                    fieldKey="cra_organic.organic_formulations"
                    placeholder="-- Select organic formulations --"
                    searchPlaceholder="Search organic formulations..."
                  />

                  {/* Per-Crop & Per-Formulation Quantity & Covered Area (ha) Table */}
                  <div className="bg-white rounded-xl border border-amber-200/80 overflow-hidden">
                    <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-950">
                        Crop &amp; Formulation-Wise Quantity Used &amp; Covered Area (ha) — Organic Formulations
                      </span>
                      <div className="flex items-center gap-3 text-[11px] font-semibold text-amber-900">
                        <span>Total Quintal: {formSummary.totalQuintal}</span>
                        <span>Total Liter: {formSummary.totalLiter}</span>
                        <span>Total Area: {formSummary.totalCoveredAreaHa} ha</span>
                      </div>
                    </div>

                    {cropsSelected.length === 0 || organicFormulations.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500">
                        Select at least one <strong>Crop Name</strong> above and one or more{' '}
                        <strong>Organic Formulations</strong> to enter Quantity Used (Quintal / Liter)
                        and Covered Area (ha) separately for each formulation under each crop.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5 font-semibold">#</th>
                              <th className="px-3.5 py-2.5 font-semibold">Crop &amp; Organic Formulation Name</th>
                              <th className="px-3.5 py-2.5 font-semibold">Quantity Used</th>
                              <th className="px-3.5 py-2.5 font-semibold">Unit (Quintal / Liter)</th>
                              <th className="px-3.5 py-2.5 font-semibold">Covered Area (ha)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {cropsSelected.map((crop, cropIdx) => {
                              const cropLabel =
                                crop === 'Other' && cropsOther.trim()
                                  ? `Other (${cropsOther.trim()})`
                                  : crop;
                              const cropRows = formulationCropUsages.filter(
                                (r) => r.cropName.toLowerCase() === crop.toLowerCase()
                              );
                              const cropStats = parseUsageRowsForPayload(cropRows);
                              return (
                                <React.Fragment key={crop}>
                                  <tr className="bg-amber-50/60 border-t border-amber-200/70">
                                    <td
                                      colSpan={5}
                                      className="px-3.5 py-2 text-xs font-bold text-amber-950"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span>
                                          {cropIdx + 1}. Crop: {cropLabel}{' '}
                                          <span className="font-normal text-amber-800">
                                            ({cropRows.length} formulation
                                            {cropRows.length === 1 ? '' : 's'})
                                          </span>
                                        </span>
                                        <span className="text-[11px] font-semibold text-amber-900">
                                          {cropStats.totalLiter > 0
                                            ? `${cropStats.totalLiter} L `
                                            : ''}
                                          {cropStats.totalQuintal > 0
                                            ? `${cropStats.totalQuintal} Qtl `
                                            : ''}
                                          · Area: {cropStats.totalCoveredAreaHa} ha
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                  {cropRows.map((row, inputIdx) => (
                                    <tr
                                      key={`${row.cropName}::${row.inputName}`}
                                      className="hover:bg-amber-50/20"
                                    >
                                      <td className="px-3.5 py-2 text-slate-400 font-mono pl-6">
                                        {cropIdx + 1}.{inputIdx + 1}
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <div className="font-semibold text-slate-800">
                                          {row.inputName}
                                        </div>
                                        <div className="text-[11px] text-amber-800">
                                          for {cropLabel}
                                        </div>
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={row.quantityUsed}
                                          onChange={(e) =>
                                            handleUpdateCropUsage(
                                              'formulations',
                                              row.cropName,
                                              row.inputName,
                                              { quantityUsed: e.target.value }
                                            )
                                          }
                                          placeholder="0.00"
                                          className="w-28 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                                        />
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <select
                                          value={row.unit}
                                          onChange={(e) =>
                                            handleUpdateCropUsage(
                                              'formulations',
                                              row.cropName,
                                              row.inputName,
                                              { unit: e.target.value as OrganicQuantityUnit }
                                            )
                                          }
                                          className="w-28 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                        >
                                          {ORGANIC_QUANTITY_UNITS.map((u) => (
                                            <option key={u} value={u}>
                                              {u}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                      <td className="px-3.5 py-2">
                                        <input
                                          type="number"
                                          step="0.0001"
                                          min="0"
                                          value={row.coveredAreaHa}
                                          onChange={(e) =>
                                            handleUpdateCropUsage(
                                              'formulations',
                                              row.cropName,
                                              row.inputName,
                                              { coveredAreaHa: e.target.value }
                                            )
                                          }
                                          placeholder="0.00 ha"
                                          className="w-32 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                                        />
                                      </td>
                                    </tr>
                                  ))}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Section 5: Remarks */}
            <div className="pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Remarks / Field Observations
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional notes on preparation, dosage, soil response..."
                  className={inputCls}
                />
              </div>
            </div>

            {/* Submit Actions */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => resetForm(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Form</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-sm transition"
              >
                <Save className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Saving...'
                    : editingId
                      ? 'Update Record'
                      : 'Save Organic Fertilizers & Formulations Entry'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Summary KPIs & Register Table */}
      {!hideSummaryTable && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500">Total Entries</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{kpis.total}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {kpis.uniqueFarmers} unique farmers
              </div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200 p-4">
              <div className="text-[11px] font-semibold text-emerald-700">
                Organic Fertilizers Entries
              </div>
              <div className="text-xl font-bold text-emerald-900 mt-1">{kpis.fertEntries}</div>
              <div className="text-[11px] text-emerald-600 mt-0.5">Tab 1 submissions</div>
            </div>
            <div className="bg-white rounded-xl border border-amber-200 p-4">
              <div className="text-[11px] font-semibold text-amber-700">
                Organic Formulations Entries
              </div>
              <div className="text-xl font-bold text-amber-900 mt-1">{kpis.formEntries}</div>
              <div className="text-[11px] text-amber-600 mt-0.5">Tab 2 submissions</div>
            </div>
            <div className="bg-white rounded-xl border border-teal-200 p-4">
              <div className="text-[11px] font-semibold text-teal-700">Total Covered Area</div>
              <div className="text-xl font-bold text-teal-900 mt-1">
                {kpis.totalArea.toFixed(2)} ha
              </div>
              <div className="text-[11px] text-teal-600 mt-0.5">Across selected crops</div>
            </div>
          </div>

          {/* Register Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL} Register ({filteredRecords.length})
                </h4>
                <p className="text-xs text-slate-500">
                  Filter by Reporting Period, Year, or Tab Type and export full details to CSV.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExport}
                disabled={filteredRecords.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>

            {/* Filter Bar */}
            <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center gap-2.5">
              <div className="flex-1 min-w-[200px] flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Farmer, Family ID, Khasra, Crop, Fertilizer, Village..."
                    className="w-full pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                >
                  <option value="ALL">All Years</option>
                  {distinctYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <select
                  value={periodFilter}
                  onChange={(e) => setPeriodFilter(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                >
                  <option value="ALL">All Periods</option>
                  {ORGANIC_REPORTING_PERIODS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <select
                  value={inputTypeFilter}
                  onChange={(e) =>
                    setInputTypeFilter(
                      e.target.value as 'ALL' | 'FERTILIZER' | 'FORMULATION'
                    )
                  }
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                >
                  <option value="ALL">All Inputs (Tab 1 & Tab 2)</option>
                  <option value="FERTILIZER">Organic Fertilizers Only</option>
                  <option value="FORMULATION">Organic Formulations Only</option>
                </select>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">#</th>
                    <th className="px-3.5 py-2.5 font-semibold">Family / Member ID</th>
                    <th className="px-3.5 py-2.5 font-semibold">Farmer & Village</th>
                    <th className="px-3.5 py-2.5 font-semibold">Year & Period</th>
                    <th className="px-3.5 py-2.5 font-semibold">Selected Crops</th>
                    <th className="px-3.5 py-2.5 font-semibold">Tab 1: Organic Fertilizers</th>
                    <th className="px-3.5 py-2.5 font-semibold">Tab 2: Organic Formulations</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        No Organic Fertilizers & Organic Formulations entries found.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec, idx) => {
                      const fd = (rec.formData || {}) as Partial<OrganicFertilizersFormulationsFormData>;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-2.5 text-slate-500 font-mono">{idx + 1}</td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px]">
                            <div className="font-semibold text-blue-800">
                              Fam: {fd.familyUniqueId || '—'}
                            </div>
                            <div className="text-slate-600">
                              Mem: {fd.memberUniqueId || rec.uniqueId || '—'}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-semibold text-slate-900">{rec.nameOfFarmer}</div>
                            <div className="text-[11px] text-slate-500">
                              {rec.village}
                              {fd.khasraNumber ? ` · Khasra ${fd.khasraNumber}` : ''}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-semibold text-slate-800">{rec.year}</div>
                            <div className="text-[11px] text-slate-600">
                              {fd.reportingPeriod || '—'}: {fd.reportingPeriodDetail || rec.season}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 max-w-[180px]">
                            <span className="text-slate-700 line-clamp-2">
                              {formatCropsLabel(fd.cropsSelected || [], fd.cropsOther)}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 max-w-[260px]">
                            {(fd.organicFertilizers || []).length > 0 ? (
                              <div className="space-y-1">
                                <div className="font-medium text-emerald-800 line-clamp-2">
                                  {(fd.organicFertilizers || []).join(', ')}
                                </div>
                                {Array.isArray(fd.fertilizerCropUsages) &&
                                  fd.fertilizerCropUsages.length > 0 && (
                                    <div className="text-[11px] text-slate-600 space-y-0.5">
                                      {fd.fertilizerCropUsages.slice(0, 3).map((u, i) => (
                                        <div key={`${u.cropName}-${u.inputName || i}`} className="truncate">
                                          <span className="font-semibold">{u.cropName}</span>
                                          {u.inputName ? ` · ${u.inputName}` : ''}: {u.quantityUsed}{' '}
                                          {u.unit} ({u.coveredAreaHa} ha)
                                        </div>
                                      ))}
                                      {fd.fertilizerCropUsages.length > 3 && (
                                        <div className="text-[10px] text-emerald-700 font-semibold">
                                          +{fd.fertilizerCropUsages.length - 3} more…
                                        </div>
                                      )}
                                    </div>
                                  )}
                                <div className="text-[11px] font-semibold text-slate-500">
                                  Total:{' '}
                                  {fd.fertilizerTotalQuintal ? `${fd.fertilizerTotalQuintal} Qtl ` : ''}
                                  {fd.fertilizerTotalLiter ? `${fd.fertilizerTotalLiter} L ` : ''}
                                  ({fd.fertilizerTotalCoveredAreaHa ?? 0} ha)
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 max-w-[260px]">
                            {(fd.organicFormulations || []).length > 0 ? (
                              <div className="space-y-1">
                                <div className="font-medium text-amber-800 line-clamp-2">
                                  {(fd.organicFormulations || []).join(', ')}
                                </div>
                                {Array.isArray(fd.formulationCropUsages) &&
                                  fd.formulationCropUsages.length > 0 && (
                                    <div className="text-[11px] text-slate-600 space-y-0.5">
                                      {fd.formulationCropUsages.slice(0, 3).map((u, i) => (
                                        <div key={`${u.cropName}-${u.inputName || i}`} className="truncate">
                                          <span className="font-semibold">{u.cropName}</span>
                                          {u.inputName ? ` · ${u.inputName}` : ''}: {u.quantityUsed}{' '}
                                          {u.unit} ({u.coveredAreaHa} ha)
                                        </div>
                                      ))}
                                      {fd.formulationCropUsages.length > 3 && (
                                        <div className="text-[10px] text-amber-700 font-semibold">
                                          +{fd.formulationCropUsages.length - 3} more…
                                        </div>
                                      )}
                                    </div>
                                  )}
                                <div className="text-[11px] font-semibold text-slate-500">
                                  Total:{' '}
                                  {fd.formulationTotalLiter ? `${fd.formulationTotalLiter} L ` : ''}
                                  {fd.formulationTotalQuintal ? `${fd.formulationTotalQuintal} Qtl ` : ''}
                                  ({fd.formulationTotalCoveredAreaHa ?? 0} ha)
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingRecord(rec)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                                title="View Details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEdit(rec)}
                                className="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                                title="Edit Entry"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void onDelete(rec.id)}
                                  className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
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

      {/* Details Modal */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL} — Record Details
                </h4>
                <p className="text-[11px] text-slate-500">
                  {viewingRecord.nameOfFarmer} · {viewingRecord.village}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {(() => {
                const fd = (viewingRecord.formData ||
                  {}) as Partial<OrganicFertilizersFormulationsFormData>;
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                      <div>
                        <span className="text-slate-500 block">Family Unique ID</span>
                        <span className="font-mono font-semibold">{fd.familyUniqueId || '—'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Member Unique ID</span>
                        <span className="font-mono font-semibold">
                          {fd.memberUniqueId || viewingRecord.uniqueId || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Farmer Name</span>
                        <span className="font-semibold">{viewingRecord.nameOfFarmer}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Father / Husband</span>
                        <span className="font-medium">
                          {viewingRecord.fatherHusbandName || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Aadhaar / Mobile</span>
                        <span className="font-mono">
                          {fd.aadhaarNo || '—'} / {fd.mobileNo || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Khasra / Rakba (ha)</span>
                        <span className="font-medium">
                          {fd.khasraNumber || '—'} ({fd.totalRakbaHa ?? 0} ha)
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Year & Reporting Period</span>
                        <span className="font-semibold">
                          {viewingRecord.year} · {fd.reportingPeriod}: {fd.reportingPeriodDetail}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Crop Season Filter</span>
                        <span className="font-medium">{fd.cropSeasonFilter || 'All Seasons'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Selected Crops</span>
                        <span className="font-medium">
                          {formatCropsLabel(fd.cropsSelected || [], fd.cropsOther)}
                        </span>
                      </div>
                    </div>

                    {(fd.organicFertilizers || []).length > 0 && (
                      <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                        <div className="font-bold text-emerald-900">
                          Tab 1: Use of Organic Fertilizers
                        </div>
                        <div className="text-emerald-800">
                          <strong>Fertilizers:</strong> {(fd.organicFertilizers || []).join(', ')}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs bg-white rounded-lg border border-emerald-100">
                            <thead className="bg-emerald-50 text-emerald-900">
                              <tr>
                                <th className="px-3 py-1.5 text-left">Crop</th>
                                <th className="px-3 py-1.5 text-left">Fertilizer Name</th>
                                <th className="px-3 py-1.5 text-right">Quantity</th>
                                <th className="px-3 py-1.5 text-right">Covered Area (ha)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-emerald-100">
                              {(fd.fertilizerCropUsages || []).map((u, i) => (
                                <tr key={`${u.cropName}::${u.inputName || i}`}>
                                  <td className="px-3 py-1.5 font-medium">{u.cropName}</td>
                                  <td className="px-3 py-1.5 font-semibold text-emerald-900">
                                    {u.inputName || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 text-right">
                                    {u.quantityUsed} {u.unit}
                                  </td>
                                  <td className="px-3 py-1.5 text-right">{u.coveredAreaHa} ha</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {(fd.organicFormulations || []).length > 0 && (
                      <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200 space-y-2">
                        <div className="font-bold text-amber-900">
                          Tab 2: Use of Organic Formulations
                        </div>
                        <div className="text-amber-800">
                          <strong>Formulations:</strong> {(fd.organicFormulations || []).join(', ')}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs bg-white rounded-lg border border-amber-100">
                            <thead className="bg-amber-50 text-amber-900">
                              <tr>
                                <th className="px-3 py-1.5 text-left">Crop</th>
                                <th className="px-3 py-1.5 text-left">Formulation Name</th>
                                <th className="px-3 py-1.5 text-right">Quantity</th>
                                <th className="px-3 py-1.5 text-right">Covered Area (ha)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-amber-100">
                              {(fd.formulationCropUsages || []).map((u, i) => (
                                <tr key={`${u.cropName}::${u.inputName || i}`}>
                                  <td className="px-3 py-1.5 font-medium">{u.cropName}</td>
                                  <td className="px-3 py-1.5 font-semibold text-amber-900">
                                    {u.inputName || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 text-right">
                                    {u.quantityUsed} {u.unit}
                                  </td>
                                  <td className="px-3 py-1.5 text-right">{u.coveredAreaHa} ha</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {(fd.remarks || viewingRecord.remark) && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-slate-500 block font-semibold mb-0.5">Remarks</span>
                        <p className="text-slate-800">{fd.remarks || viewingRecord.remark}</p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
