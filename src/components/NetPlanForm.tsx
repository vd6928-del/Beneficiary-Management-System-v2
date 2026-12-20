/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Beneficiary,
  Form10NetPlanRecord,
  LandRecord,
  NetPlanCultivableWorkRow,
  NetPlanCultivationRow,
  NetPlanData,
  NetPlanLandCapabilityColumn,
  NetPlanNalaWorkRow,
  NetPlanWastelandWorkRow,
  VillageType,
} from '../types';
import { generateId } from '../utils';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import {
  ProjectGeoLinkSelector,
  DatePeriodPicker,
  ManagedDropdown,
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ProjectGeoSelection,
  MONTH_OPTIONS,
  deriveYearMonthFromDate,
  formatYearFY,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Eye,
  FileText,
  Layers,
  Map as MapIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Trash2,
  Trees,
  Waves,
  X,
} from 'lucide-react';

interface NetPlanFormProps {
  netPlans: Form10NetPlanRecord[];
  beneficiaries: Beneficiary[];
  landRecords?: LandRecord[];
  permissionError?: string | null;
  onRetrySync?: () => void;
  onAdd: (record: Form10NetPlanRecord) => void;
  onUpdate: (record: Form10NetPlanRecord) => void;
  onDelete: (id: string) => void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form10NetPlanRecord | null;
  onClearExternalEdit?: () => void;
}

const SEASON_OPTIONS = ['खरीफ', 'रबी', 'जायद', 'वार्षिक'];
const IRRIGATION_OPTIONS = ['सिंचित', 'असिंचित'];
const SLOPE_OPTIONS = ['0-1', '1-3', '3-5', '5-10', '10-15', '15-25', '25-33', '>33'];
const SOIL_DEPTH_OPTIONS = ['0-7.5', '7.5-22.5', '22.5-45', '45-90', '>90'];
const SOIL_TYPE_OPTIONS = ['काली', 'दोमट', 'रेतीली', 'सेहेरा', 'मुरमीली'];
const EROSION_OPTIONS = ['बिल्कुल नहीं', 'थोड़ी बहुत', 'साधारण', 'अधिक'];

const WASTELAND_ACTIVITY_ITEMS: Array<{
  key: keyof NetPlanData['wastelandActivities'];
  label: string;
}> = [
  { key: 'afforestation', label: 'वनीकरण' },
  { key: 'fodderDevelopment', label: 'चारा विकास' },
  { key: 'agroforestry', label: 'वन खेती' },
  { key: 'fruitFodder', label: 'फल, चारा' },
];

const CULTIVABLE_ACTIVITY_ITEMS: Array<{
  key: keyof NetPlanData['cultivableActivities'];
  label: string;
}> = [
  { key: 'unirrigatedSingleCrop', label: 'असिंचित एक फसली' },
  { key: 'unirrigatedDoubleCrop', label: 'असिंचित दो फसली' },
  { key: 'irrigatedMultiCrop', label: 'सिंचित भूमि दो/तीन फसली' },
  { key: 'agriHorticulture', label: 'कृषि, फलोउद्यान' },
];

const toNum = (val: string | number | undefined | null): number => {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const n = parseFloat(String(val ?? '').trim());
  return Number.isFinite(n) ? n : 0;
};

const emptyLandCol = (): NetPlanLandCapabilityColumn => ({
  areaHa: '',
  slopePct: '',
  soilDepthCm: '',
  soilType: '',
  erosionStatus: '',
});

const createCultivationRow = (season = ''): NetPlanCultivationRow => ({
  id: generateId(),
  season,
  irrigationType: '',
  cropType: '',
  areaHa: '',
  grainProduction: '',
  fodderProduction: '',
});

const createWastelandWorkRow = (): NetPlanWastelandWorkRow => ({
  id: generateId(),
  treatment: '',
  lengthM: '',
  widthM: '',
  heightM: '',
  plantCount: '',
  plantType: '',
});

const createNalaWorkRow = (): NetPlanNalaWorkRow => ({
  id: generateId(),
  treatmentType: '',
  lengthM: '',
  widthM: '',
  avgHeightM: '',
  totalEarthworkCum: '',
});

const createCultivableWorkRow = (): NetPlanCultivableWorkRow => ({
  id: generateId(),
  irrigationType: '',
  treatmentType: '',
  bundNo: '',
  proposedLength: '',
  currentDimensions: '',
  proposedDimensions: '',
  outlet: '',
  plantTypeAndCount: '',
});

const createDefaultNetPlanData = (): NetPlanData => ({
  cultivationRows: [createCultivationRow(), createCultivationRow()],
  wastelandBreakdown: {
    grazingLandHa: '',
    bushesLandHa: '',
    stonyLandHa: '',
  },
  landCapability: {
    irrigated: emptyLandCol(),
    unirrigated: emptyLandCol(),
    wasteland: emptyLandCol(),
  },
  wastelandActivities: {
    afforestation: false,
    fodderDevelopment: false,
    agroforestry: false,
    fruitFodder: false,
  },
  wastelandWorks: [createWastelandWorkRow(), createWastelandWorkRow()],
  nalaWorks: [createNalaWorkRow(), createNalaWorkRow()],
  cultivableActivities: {
    unirrigatedSingleCrop: false,
    unirrigatedDoubleCrop: false,
    irrigatedMultiCrop: false,
    agriHorticulture: false,
  },
  cultivableWorks: [createCultivableWorkRow(), createCultivableWorkRow()],
  signatures: {
    farmerCouple: '',
    technicalWorker: '',
    vasundharaSevak: '',
    communityOrganizer: '',
  },
});

const normalizeNetPlanData = (raw?: Partial<NetPlanData> | null): NetPlanData => {
  const base = createDefaultNetPlanData();
  if (!raw || typeof raw !== 'object') return base;
  return {
    familyUniqueId: typeof raw.familyUniqueId === 'string' ? raw.familyUniqueId : undefined,
    landRecordId: typeof raw.landRecordId === 'string' ? raw.landRecordId : undefined,
    cultivationRows:
      Array.isArray(raw.cultivationRows) && raw.cultivationRows.length > 0
        ? raw.cultivationRows.map((r) => ({ ...createCultivationRow(), ...r, id: r.id || generateId() }))
        : base.cultivationRows,
    wastelandBreakdown: {
      ...base.wastelandBreakdown,
      ...(raw.wastelandBreakdown || {}),
    },
    landCapability: {
      irrigated: { ...base.landCapability.irrigated, ...(raw.landCapability?.irrigated || {}) },
      unirrigated: { ...base.landCapability.unirrigated, ...(raw.landCapability?.unirrigated || {}) },
      wasteland: { ...base.landCapability.wasteland, ...(raw.landCapability?.wasteland || {}) },
    },
    wastelandActivities: {
      ...base.wastelandActivities,
      ...(raw.wastelandActivities || {}),
    },
    wastelandWorks:
      Array.isArray(raw.wastelandWorks) && raw.wastelandWorks.length > 0
        ? raw.wastelandWorks.map((r) => ({ ...createWastelandWorkRow(), ...r, id: r.id || generateId() }))
        : base.wastelandWorks,
    nalaWorks:
      Array.isArray(raw.nalaWorks) && raw.nalaWorks.length > 0
        ? raw.nalaWorks.map((r) => ({ ...createNalaWorkRow(), ...r, id: r.id || generateId() }))
        : base.nalaWorks,
    cultivableActivities: {
      ...base.cultivableActivities,
      ...(raw.cultivableActivities || {}),
    },
    cultivableWorks:
      Array.isArray(raw.cultivableWorks) && raw.cultivableWorks.length > 0
        ? raw.cultivableWorks.map((r) => ({ ...createCultivableWorkRow(), ...r, id: r.id || generateId() }))
        : base.cultivableWorks,
    signatures: {
      ...base.signatures,
      ...(raw.signatures || {}),
    },
  };
};

export default function NetPlanForm({
  netPlans,
  beneficiaries,
  landRecords = [],
  permissionError = null,
  onRetrySync,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: NetPlanFormProps) {
  const { allVillages, getOptions } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const seasonOptions = useMemo(() => getOptions('netplan_season', SEASON_OPTIONS), [getOptions]);
  const irrigationOptions = useMemo(() => getOptions('netplan_irrigation', IRRIGATION_OPTIONS), [getOptions]);
  const slopeOptions = useMemo(() => getOptions('netplan_slope', SLOPE_OPTIONS), [getOptions]);
  const soilDepthOptions = useMemo(() => getOptions('netplan_soil_depth', SOIL_DEPTH_OPTIONS), [getOptions]);
  const soilTypeOptions = useMemo(() => getOptions('netplan_soil_type', SOIL_TYPE_OPTIONS), [getOptions]);
  const erosionOptions = useMemo(() => getOptions('netplan_erosion', EROSION_OPTIONS), [getOptions]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const initialPeriod = deriveYearMonthFromDate(todayStr);

  const [activePage, setActivePage] = useState<1 | 2 | 3>(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Header / Land Summary fields
  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [village, setVillage] = useState<VillageType>('');
  const [farmerName, setFarmerName] = useState<string>('');
  const [uniqueId, setUniqueId] = useState<string>('');
  const [familyUniqueId, setFamilyUniqueId] = useState<string>('');
  const [selectedLandRecordId, setSelectedLandRecordId] = useState<string>('');
  const [khasraNo, setKhasraNo] = useState<string>('');
  const [planDate, setPlanDate] = useState<string>('');
  const [planYear, setPlanYear] = useState<string>('');
  const [planMonth, setPlanMonth] = useState<string>('');

  const buildPlanDateForMonth = (
    fyYearInput: string,
    monthName: string,
    currentDate: string
  ): { nextDate: string; nextFyYear: string } => {
    const monthIdx = MONTH_OPTIONS.indexOf(monthName);
    if (monthIdx < 0) {
      return { nextDate: '', nextFyYear: fyYearInput };
    }
    const monthNumber = monthIdx + 1;
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const resolvedFy =
      formatYearFY(fyYearInput) ||
      deriveYearMonthFromDate(currentDate).fyYear ||
      deriveYearMonthFromDate(todayIso).fyYear;
    const fyStartMatch = resolvedFy.match(/^(\d{4})-/);
    const fyStartYear = fyStartMatch ? Number(fyStartMatch[1]) : today.getFullYear();
    const calendarYear = monthNumber >= 4 ? fyStartYear : fyStartYear + 1;
    const maxDay = new Date(calendarYear, monthNumber, 0).getDate();

    let targetDay = 1;
    if (currentDate && /^\d{4}-\d{2}-\d{2}$/.test(currentDate)) {
      const existingDay = Number(currentDate.split('-')[2]);
      if (Number.isFinite(existingDay) && existingDay >= 1) {
        targetDay = Math.min(existingDay, maxDay);
      }
    } else if (today.getFullYear() === calendarYear && today.getMonth() + 1 === monthNumber) {
      targetDay = today.getDate();
    }

    const nextDate = `${calendarYear}-${String(monthNumber).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
    return { nextDate, nextFyYear: resolvedFy };
  };

  const handlePlanYearChange = (nextYear: string) => {
    const normalized = formatYearFY(nextYear);
    setPlanYear(normalized);
    if (!normalized) return;
    const activeMonth = planMonth || deriveYearMonthFromDate(planDate).month;
    if (activeMonth) {
      const { nextDate } = buildPlanDateForMonth(normalized, activeMonth, planDate);
      setPlanMonth(activeMonth);
      setPlanDate(nextDate);
    }
  };

  const handlePlanMonthChange = (nextMonth: string) => {
    setPlanMonth(nextMonth);
    if (!nextMonth) {
      setPlanDate('');
      return;
    }
    const { nextDate, nextFyYear } = buildPlanDateForMonth(planYear, nextMonth, planDate);
    setPlanDate(nextDate);
    if (nextFyYear && nextFyYear !== planYear) {
      setPlanYear(nextFyYear);
    }
  };

  const handlePlanDateChange = (nextDate: string) => {
    setPlanDate(nextDate);
    if (!nextDate) {
      setPlanMonth('');
      return;
    }
    const derived = deriveYearMonthFromDate(nextDate);
    if (derived.fyYear) setPlanYear(derived.fyYear);
    if (derived.month) setPlanMonth(derived.month);
  };
  const [irrigatedLandHa, setIrrigatedLandHa] = useState<string>('');
  const [unirrigatedLandHa, setUnirrigatedLandHa] = useState<string>('');
  const [wastelandHa, setWastelandHa] = useState<string>('');
  const [manualTotalArea, setManualTotalArea] = useState<string>('');
  const [netPlanData, setNetPlanData] = useState<NetPlanData>(() => createDefaultNetPlanData());

  // Registry filters & modals
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [villageFilter, setVillageFilter] = useState<string>('ALL');
  const [viewingRecord, setViewingRecord] = useState<Form10NetPlanRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Form10NetPlanRecord | null>(null);

  // Derived totals
  const computedSumAreaHa = useMemo(
    () => Number((toNum(irrigatedLandHa) + toNum(unirrigatedLandHa) + toNum(wastelandHa)).toFixed(3)),
    [irrigatedLandHa, unirrigatedLandHa, wastelandHa]
  );

  const effectiveTotalAreaHa = useMemo(() => {
    if (manualTotalArea.trim() !== '') return Number(toNum(manualTotalArea).toFixed(3));
    return computedSumAreaHa;
  }, [manualTotalArea, computedSumAreaHa]);

  // Matching Land Records linked to the selected beneficiary (or their Family Unique ID)
  const beneficiaryLandRecords = useMemo(() => {
    const cleanUid = uniqueId.trim().toLowerCase();
    const cleanFamilyId = familyUniqueId.trim().toLowerCase();
    const cleanName = farmerName.trim().toLowerCase();
    if (!cleanUid && !cleanFamilyId && !cleanName) return [];

    if (cleanUid) {
      const byUid = landRecords.filter(
        (lr) => String(lr.uniqueId ?? '').trim().toLowerCase() === cleanUid
      );
      if (byUid.length > 0) return byUid;
    }

    if (cleanFamilyId) {
      const familyMemberUids = new Set(
        beneficiaries
          .filter(
            (b) => resolveBeneficiaryFamilyUniqueId(b).trim().toLowerCase() === cleanFamilyId
          )
          .map((b) => String(b.uniqueId ?? '').trim().toLowerCase())
          .filter(Boolean)
      );
      if (familyMemberUids.size > 0) {
        const byFamily = landRecords.filter((lr) =>
          familyMemberUids.has(String(lr.uniqueId ?? '').trim().toLowerCase())
        );
        if (byFamily.length > 0) return byFamily;
      }
    }

    if (!cleanName) return [];
    return landRecords.filter((lr) => {
      const lrName = String(lr.farmerName ?? '').trim().toLowerCase();
      if (lrName !== cleanName) return false;
      const activeVillage = (projectGeo.villageName || village || '').trim().toLowerCase();
      if (activeVillage && lr.village) {
        return lr.village.trim().toLowerCase() === activeVillage;
      }
      return true;
    });
  }, [landRecords, beneficiaries, uniqueId, familyUniqueId, farmerName, projectGeo.villageName, village]);

  const linkedLandRecord = useMemo(
    () => beneficiaryLandRecords.find((lr) => lr.id === selectedLandRecordId) || null,
    [beneficiaryLandRecords, selectedLandRecordId]
  );

  // Kul Rakba dropdown options derived from the selected Khasra's Land Record
  const kulRakbaOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    const addOpt = (num: number, desc: string) => {
      if (!Number.isFinite(num) || num <= 0) return;
      const val = String(Number(num.toFixed(3)));
      const key = Number(num.toFixed(3)).toFixed(3);
      if (seen.has(key)) return;
      seen.add(key);
      opts.push({ value: val, label: `${Number(num.toFixed(3)).toFixed(2)} हे. — ${desc}` });
    };

    if (linkedLandRecord) {
      addOpt(toNum(linkedLandRecord.totalLandHoldingHa), 'कुल जोत रकबा (Total Holding)');
      addOpt(toNum(linkedLandRecord.cultivableAreaHa), 'कृषि योग्य रकबा (Cultivable)');
      addOpt(toNum(linkedLandRecord.netSownAreaHa), 'शुद्ध बोया रकबा (Net Sown)');
    }

    if (computedSumAreaHa > 0) {
      addOpt(computedSumAreaHa, 'दर्ज भूमि योग (सिंचित + असिंचित + बंजर)');
    }

    const manualNum = toNum(manualTotalArea);
    if (manualTotalArea.trim() !== '' && manualNum > 0) {
      addOpt(manualNum, 'सहेजा गया कुल रकबा');
    }

    return opts;
  }, [linkedLandRecord, computedSumAreaHa, manualTotalArea]);

  const handleKhasraSelect = (recordId: string) => {
    setSelectedLandRecordId(recordId);
    if (!recordId) {
      setKhasraNo('');
      setManualTotalArea('');
      return;
    }
    const lr = beneficiaryLandRecords.find((item) => item.id === recordId) || null;
    if (!lr) {
      setKhasraNo('');
      setManualTotalArea('');
      return;
    }
    setKhasraNo(lr.khasraNumber || '');
    const primaryArea =
      toNum(lr.totalLandHoldingHa) > 0
        ? toNum(lr.totalLandHoldingHa)
        : toNum(lr.cultivableAreaHa) > 0
          ? toNum(lr.cultivableAreaHa)
          : toNum(lr.netSownAreaHa);
    setManualTotalArea(primaryArea > 0 ? String(Number(primaryArea.toFixed(3))) : '');
  };

  const wastelandBreakdownTotalHa = useMemo(
    () =>
      Number(
        (
          toNum(netPlanData.wastelandBreakdown.grazingLandHa) +
          toNum(netPlanData.wastelandBreakdown.bushesLandHa) +
          toNum(netPlanData.wastelandBreakdown.stonyLandHa)
        ).toFixed(3)
      ),
    [netPlanData.wastelandBreakdown]
  );

  const totalProposedPlants = useMemo(
    () =>
      netPlanData.wastelandWorks.reduce((acc, row) => acc + Math.max(0, Math.round(toNum(row.plantCount))), 0),
    [netPlanData.wastelandWorks]
  );

  const totalNalaEarthworkCum = useMemo(
    () =>
      Number(
        netPlanData.nalaWorks.reduce((acc, row) => acc + toNum(row.totalEarthworkCum), 0).toFixed(2)
      ),
    [netPlanData.nalaWorks]
  );

  const totalPlannedWorksCount = useMemo(() => {
    const wCount = netPlanData.wastelandWorks.filter(
      (r) => r.treatment.trim() || r.lengthM.trim() || r.plantCount.trim()
    ).length;
    const nCount = netPlanData.nalaWorks.filter(
      (r) => r.treatmentType.trim() || r.lengthM.trim() || r.totalEarthworkCum.trim()
    ).length;
    const cCount = netPlanData.cultivableWorks.filter(
      (r) => r.treatmentType.trim() || r.bundNo.trim() || r.proposedLength.trim()
    ).length;
    return wCount + nCount + cCount;
  }, [netPlanData.wastelandWorks, netPlanData.nalaWorks, netPlanData.cultivableWorks]);

  const resetForm = () => {
    setEditingId(null);
    setFormError(null);
    setActivePage(1);
    setProjectGeo(EMPTY_PROJECT_GEO);
    setVillage('');
    setFarmerName('');
    setUniqueId('');
    setFamilyUniqueId('');
    setSelectedLandRecordId('');
    setKhasraNo('');
    setPlanDate('');
    setPlanYear('');
    setPlanMonth('');
    setIrrigatedLandHa('');
    setUnirrigatedLandHa('');
    setWastelandHa('');
    setManualTotalArea('');
    setNetPlanData(createDefaultNetPlanData());
  };

  const handleBeneficiaryAutofill = (b: Beneficiary) => {
    setFarmerName(b.name);
    setUniqueId(b.uniqueId);
    setFamilyUniqueId(resolveBeneficiaryFamilyUniqueId(b));
    setSelectedLandRecordId('');
    setKhasraNo('');
    setManualTotalArea('');
    const resolvedGeo = resolveGeoSelection({
      organizationId: b.organizationId || projectGeo.organizationId,
      organizationName: b.organizationName || projectGeo.organizationName,
      projectId: b.projectId || projectGeo.projectId,
      projectName: b.projectName || projectGeo.projectName,
      stateName: b.stateName || '',
      districtName: b.districtName || '',
      tehsilName: b.tehsilName || '',
      blockName: b.blockName || '',
      clusterName: b.clusterName || b.cluster || '',
      gramPanchayat: b.gramPanchayat || '',
      villageName: b.village || b.villageName || '',
    });
    setProjectGeo(resolvedGeo);
    if (resolvedGeo.villageName || b.village) {
      setVillage((resolvedGeo.villageName || b.village) as VillageType);
    }
    setNetPlanData((prev) => ({
      ...prev,
      signatures: {
        ...prev.signatures,
        farmerCouple: prev.signatures.farmerCouple || b.name,
      },
    }));
  };

  const handleClearBeneficiary = () => {
    setFarmerName('');
    setUniqueId('');
    setFamilyUniqueId('');
    setSelectedLandRecordId('');
    setKhasraNo('');
    setManualTotalArea('');
  };

  // Updaters for Page 1
  const updateCultivationRow = (
    id: string,
    field: keyof Omit<NetPlanCultivationRow, 'id'>,
    value: string
  ) => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivationRows: prev.cultivationRows.map((row) =>
        row.id === id ? { ...row, [field]: value } : row
      ),
    }));
  };

  const addCultivationRow = () => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivationRows: [...prev.cultivationRows, createCultivationRow()],
    }));
  };

  const removeCultivationRow = (id: string) => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivationRows:
        prev.cultivationRows.length > 1
          ? prev.cultivationRows.filter((row) => row.id !== id)
          : prev.cultivationRows,
    }));
  };

  const updateLandCapability = (
    col: keyof NetPlanData['landCapability'],
    field: keyof NetPlanLandCapabilityColumn,
    value: string
  ) => {
    setNetPlanData((prev) => ({
      ...prev,
      landCapability: {
        ...prev.landCapability,
        [col]: {
          ...prev.landCapability[col],
          [field]: value,
        },
      },
    }));
  };

  // Updaters for Page 2
  const updateWastelandWorkRow = (
    id: string,
    field: keyof Omit<NetPlanWastelandWorkRow, 'id'>,
    value: string
  ) => {
    setNetPlanData((prev) => ({
      ...prev,
      wastelandWorks: prev.wastelandWorks.map((row) =>
        row.id === id ? { ...row, [field]: value } : row
      ),
    }));
  };

  const addWastelandWorkRow = () => {
    setNetPlanData((prev) => ({
      ...prev,
      wastelandWorks: [...prev.wastelandWorks, createWastelandWorkRow()],
    }));
  };

  const removeWastelandWorkRow = (id: string) => {
    setNetPlanData((prev) => ({
      ...prev,
      wastelandWorks:
        prev.wastelandWorks.length > 1
          ? prev.wastelandWorks.filter((row) => row.id !== id)
          : prev.wastelandWorks,
    }));
  };

  const updateNalaWorkRow = (
    id: string,
    field: keyof Omit<NetPlanNalaWorkRow, 'id'>,
    value: string
  ) => {
    setNetPlanData((prev) => ({
      ...prev,
      nalaWorks: prev.nalaWorks.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, [field]: value };
        // Auto-compute totalEarthworkCum = L * W * H whenever L, W, or avgH changes
        if (field === 'lengthM' || field === 'widthM' || field === 'avgHeightM') {
          const l = toNum(next.lengthM);
          const w = toNum(next.widthM);
          const h = toNum(next.avgHeightM);
          if (l > 0 && w > 0 && h > 0) {
            next.totalEarthworkCum = (l * w * h).toFixed(2);
          }
        }
        return next;
      }),
    }));
  };

  const addNalaWorkRow = () => {
    setNetPlanData((prev) => ({
      ...prev,
      nalaWorks: [...prev.nalaWorks, createNalaWorkRow()],
    }));
  };

  const removeNalaWorkRow = (id: string) => {
    setNetPlanData((prev) => ({
      ...prev,
      nalaWorks:
        prev.nalaWorks.length > 1
          ? prev.nalaWorks.filter((row) => row.id !== id)
          : prev.nalaWorks,
    }));
  };

  // Updaters for Page 3
  const updateCultivableWorkRow = (
    id: string,
    field: keyof Omit<NetPlanCultivableWorkRow, 'id'>,
    value: string
  ) => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivableWorks: prev.cultivableWorks.map((row) =>
        row.id === id ? { ...row, [field]: value } : row
      ),
    }));
  };

  const addCultivableWorkRow = () => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivableWorks: [...prev.cultivableWorks, createCultivableWorkRow()],
    }));
  };

  const removeCultivableWorkRow = (id: string) => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivableWorks:
        prev.cultivableWorks.length > 1
          ? prev.cultivableWorks.filter((row) => row.id !== id)
          : prev.cultivableWorks,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const missingGeoFields: string[] = [];
    if (!projectGeo.organizationId?.trim()) missingGeoFields.push('Organization');
    if (!projectGeo.projectId?.trim()) missingGeoFields.push('Project Name');
    if (!projectGeo.stateName?.trim()) missingGeoFields.push('State');
    if (!projectGeo.districtName?.trim()) missingGeoFields.push('District');
    if (!projectGeo.tehsilName?.trim()) missingGeoFields.push('Tehsil');
    if (!projectGeo.blockName?.trim()) missingGeoFields.push('Block');
    if (!projectGeo.clusterName?.trim()) missingGeoFields.push('Cluster');
    if (!projectGeo.gramPanchayat?.trim()) missingGeoFields.push('Gram Panchayat');
    if (!(projectGeo.villageName || village).trim()) missingGeoFields.push('Village');
    if (missingGeoFields.length > 0) {
      setFormError(
        `कृपया Project & Geography Selection के सभी अनिवार्य फ़ील्ड चुनें: ${missingGeoFields.join(', ')}।`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!farmerName.trim() || !uniqueId.trim()) {
      setFormError('कृपया Beneficiary Master से पंजीकृत कृषक का चयन करें (Farmer must be strictly selected from Beneficiary Master)।');
      setActivePage(1);
      return;
    }

    const existing = editingId ? netPlans.find((r) => r.id === editingId) : null;

    const payload: Form10NetPlanRecord = {
      id: editingId || generateId(),
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || undefined,
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || undefined,
      clusterName: projectGeo.clusterName || undefined,
      gramPanchayat: projectGeo.gramPanchayat || undefined,
      month: planMonth || undefined,
      entryDate: planDate || undefined,
      village: (projectGeo.villageName || village) as VillageType,
      farmerName: farmerName.trim(),
      uniqueId: uniqueId.trim(),
      khasraNo: khasraNo.trim(),
      planDate: planDate || '',
      totalAreaHa: effectiveTotalAreaHa,
      irrigatedLandHa: Number(toNum(irrigatedLandHa).toFixed(3)),
      unirrigatedLandHa: Number(toNum(unirrigatedLandHa).toFixed(3)),
      wastelandHa: Number(toNum(wastelandHa).toFixed(3)),
      netPlanData: {
        ...netPlanData,
        familyUniqueId: familyUniqueId.trim() || undefined,
        landRecordId: selectedLandRecordId || undefined,
      },
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    if (editingId) {
      onUpdate(payload);
    } else {
      onAdd(payload);
    }
    resetForm();
  };

  const handleLoadForEdit = (record: Form10NetPlanRecord) => {
    setEditingId(record.id);
    setFormError(null);
    setActivePage(1);
    onShowEntryForm?.();
    const resolvedGeo = resolveGeoSelection({
      organizationId: record.organizationId || '',
      organizationName: record.organizationName || '',
      projectId: record.projectId || '',
      projectName: record.projectName || '',
      stateName: record.stateName || '',
      districtName: record.districtName || '',
      tehsilName: record.tehsilName || '',
      blockName: record.blockName || '',
      clusterName: record.clusterName || '',
      gramPanchayat: record.gramPanchayat || '',
      villageName: record.village || '',
    });
    setProjectGeo(resolvedGeo);
    setVillage(resolvedGeo.villageName || record.village || '');
    setFarmerName(record.farmerName || '');
    setUniqueId(record.uniqueId || '');
    const normalizedData = normalizeNetPlanData(record.netPlanData);
    const matchedBeneficiary = record.uniqueId
      ? beneficiaries.find(
          (b) => b.uniqueId.trim().toLowerCase() === record.uniqueId.trim().toLowerCase()
        )
      : undefined;
    const resolvedFamId =
      normalizedData.familyUniqueId ||
      (matchedBeneficiary ? resolveBeneficiaryFamilyUniqueId(matchedBeneficiary) : '') ||
      (record.uniqueId ? resolveBeneficiaryFamilyUniqueId({ uniqueId: record.uniqueId }) : '');
    setFamilyUniqueId(resolvedFamId);
    const matchedLr =
      (normalizedData.landRecordId &&
        landRecords.find((lr) => lr.id === normalizedData.landRecordId)) ||
      (record.khasraNo
        ? landRecords.find(
            (lr) =>
              String(lr.khasraNumber ?? '').trim().toLowerCase() ===
                record.khasraNo.trim().toLowerCase() &&
              (!record.uniqueId ||
                !lr.uniqueId ||
                lr.uniqueId.trim().toLowerCase() === record.uniqueId.trim().toLowerCase())
          )
        : undefined);
    setSelectedLandRecordId(matchedLr?.id || '');
    setKhasraNo(record.khasraNo || '');
    const pDate = record.planDate || record.entryDate || '';
    setPlanDate(pDate);
    const derived = deriveYearMonthFromDate(pDate);
    setPlanYear(derived.fyYear || '');
    setPlanMonth(derived.month || record.month || '');
    setIrrigatedLandHa(record.irrigatedLandHa ? String(record.irrigatedLandHa) : '');
    setUnirrigatedLandHa(record.unirrigatedLandHa ? String(record.unirrigatedLandHa) : '');
    setWastelandHa(record.wastelandHa ? String(record.wastelandHa) : '');
    const sum = Number(
      ((record.irrigatedLandHa || 0) + (record.unirrigatedLandHa || 0) + (record.wastelandHa || 0)).toFixed(3)
    );
    setManualTotalArea(
      record.totalAreaHa && record.totalAreaHa > 0
        ? String(Number(record.totalAreaHa.toFixed(3)))
        : sum > 0
          ? ''
          : ''
    );
    setNetPlanData(normalizedData);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      handleLoadForEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return netPlans.filter((rec) => {
      if (villageFilter !== 'ALL' && rec.village !== villageFilter) return false;
      if (!q) return true;
      return (
        rec.farmerName.toLowerCase().includes(q) ||
        rec.village.toLowerCase().includes(q) ||
        (rec.khasraNo || '').toLowerCase().includes(q) ||
        (rec.uniqueId || '').toLowerCase().includes(q) ||
        (rec.netPlanData?.familyUniqueId || '').toLowerCase().includes(q)
      );
    });
  }, [netPlans, searchQuery, villageFilter]);

  const handleExportNetPlansCSV = () => {
    const rows = filteredRecords.map((rec, idx) => {
      const data = normalizeNetPlanData(rec.netPlanData);
      const wastelandActs = WASTELAND_ACTIVITY_ITEMS.filter(
        (i) => data.wastelandActivities[i.key]
      )
        .map((i) => i.label)
        .join(', ');
      const cultivableActs = CULTIVABLE_ACTIVITY_ITEMS.filter(
        (i) => data.cultivableActivities[i.key]
      )
        .map((i) => i.label)
        .join(', ');
      const plants = data.wastelandWorks.reduce(
        (s, r) => s + Math.max(0, Math.round(toNum(r.plantCount))),
        0
      );
      const earthwork = data.nalaWorks.reduce((s, r) => s + toNum(r.totalEarthworkCum), 0);

      return {
        'S.No': idx + 1,
        'गाँव का नाम (Village)': rec.village,
        'कृषक का नाम (Farmer)': rec.farmerName,
        'Family Unique ID': data.familyUniqueId || '',
        'Unique ID': rec.uniqueId || '',
        'खसरा क्रं. (Khasra No)': rec.khasraNo || '',
        'नियोजन दिनांक (Plan Date)': rec.planDate || '',
        'कुल क्षेत्र (हे.)': rec.totalAreaHa,
        'सिंचित भूमि (हे.)': rec.irrigatedLandHa,
        'असिंचित भूमि (हे.)': rec.unirrigatedLandHa,
        'बंजर भूमि (हे.)': rec.wastelandHa,
        'चराई की जमीन (हे.)': data.wastelandBreakdown.grazingLandHa,
        'झाड़ियाँ (हे.)': data.wastelandBreakdown.bushesLandHa,
        'पथरीली जमीन (हे.)': data.wastelandBreakdown.stonyLandHa,
        'बंजर प्रस्तावित कार्य': wastelandActs,
        'बंजर कार्य संख्या': data.wastelandWorks.filter((r) => r.treatment.trim()).length,
        'प्रस्तावित पौधों की संख्या': plants,
        'नाला उपचार संख्या': data.nalaWorks.filter((r) => r.treatmentType.trim()).length,
        'नाला कुल घन खुदाई (m³)': Number(earthwork.toFixed(2)),
        'खेती योग्य प्रस्तावित कार्य': cultivableActs,
        'खेती योग्य उपचार संख्या': data.cultivableWorks.filter((r) => r.treatmentType.trim()).length,
        'किसान दंपत्ति': data.signatures.farmerCouple,
        'तकनीकी कार्यकर्ता': data.signatures.technicalWorker,
        'वसुंधरा सेवक': data.signatures.vasundharaSevak,
        'सामुदायिक संगठक': data.signatures.communityOrganizer,
      };
    });
    onExportCSV(rows, 'Bhumi_Niyojan_Patrika_Form10');
  };

  return (
    <div className="space-y-6">
      {permissionError && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Cloud Database sync notice for Net Plans (Form 10)</p>
                <p className="text-[11px] text-amber-800 mt-0.5">{permissionError}</p>
              </div>
            </div>
            {onRetrySync && (
              <button
                type="button"
                onClick={onRetrySync}
                className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold transition flex items-center gap-1.5 shrink-0 self-start sm:self-center"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Sync</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Form Header Banner */}
      {!hideEntryForm && (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 px-6 py-5 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <MapIcon className="w-6 h-6 text-emerald-200" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-bold tracking-tight">भूमि नियोजन पत्रिका</h3>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-300/30 text-[11px] font-semibold text-emerald-100">
                  Net Planning · Form 10
                </span>
                {editingId && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-[11px] font-semibold text-amber-200">
                    संपादन मोड (Editing)
                  </span>
                )}
              </div>
              <p className="text-xs text-emerald-100/85 mt-1">
                कृषक की वर्तमान भूमि उपयोग, क्षमता वर्गीकरण एवं प्रस्तावित जल-मृदा संरक्षण कार्यों का पूर्ण नियोजन प्रपत्र (3 पृष्ठ)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <DropdownManagerButton
              formTitle="Form 10: भूमि नियोजन पत्रिका (Net Plan)"
              fields={[
                { fieldKey: 'netplan_season', label: 'Seasons (मौसम)' },
                { fieldKey: 'netplan_irrigation', label: 'Irrigation Types' },
                { fieldKey: 'netplan_slope', label: 'Slope % (ढलान)' },
                { fieldKey: 'netplan_soil_depth', label: 'Soil Depth (मिट्टी की गहराई)' },
                { fieldKey: 'netplan_soil_type', label: 'Soil Types (मिट्टी के प्रकार)' },
                { fieldKey: 'netplan_erosion', label: 'Erosion Status (कटाव की स्थिति)' },
              ]}
            />
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>नया प्रपत्र (Reset)</span>
            </button>
          </div>
        </div>

        {/* Organization / Project / Geo Link */}
        <div className="px-6 py-4 bg-white border-b border-slate-200">
          <ProjectGeoLinkSelector
            value={projectGeo}
            onChange={(next) => {
              setProjectGeo(next);
              setVillage((next.villageName || '') as VillageType);
            }}
            showVillage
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

        {/* Live KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 bg-slate-50/70 border-b border-slate-200">
          <div className="p-4">
            <p className="text-[11px] font-semibold text-slate-500">कुल क्षेत्रफल (Total Area)</p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">
              {effectiveTotalAreaHa.toFixed(2)} <span className="text-xs font-medium text-slate-500">हे.</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              सिंचित {toNum(irrigatedLandHa)} · असिंचित {toNum(unirrigatedLandHa)} · बंजर {toNum(wastelandHa)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-slate-500">प्रस्तावित कार्य (Planned Works)</p>
            <p className="text-lg font-bold text-emerald-700 mt-0.5">
              {totalPlannedWorksCount} <span className="text-xs font-medium text-slate-500">उपचार</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">बंजर, नाला एवं खेती योग्य भूमि</p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-slate-500">नाला कुल घन खुदाई</p>
            <p className="text-lg font-bold text-sky-700 mt-0.5">
              {totalNalaEarthworkCum.toFixed(2)} <span className="text-xs font-medium text-slate-500">घन मी.</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">लंबाई × चौड़ाई × औसत ऊँचाई</p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-slate-500">प्रस्तावित पौधरोपण</p>
            <p className="text-lg font-bold text-teal-700 mt-0.5">
              {totalProposedPlants} <span className="text-xs font-medium text-slate-500">पौधे</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">बंजर भूमि उपचार से कुल पौधे</p>
          </div>
        </div>

        {/* 3-Page Navigation Tabs */}
        <div className="px-6 pt-4 bg-white border-b border-slate-200 flex flex-wrap gap-2">
          {[
            {
              page: 1 as const,
              title: 'पृष्ठ 1: भूमि विवरण व वर्तमान उपयोग',
              subtitle: 'कृषक, खसरा, फसल एवं भूमि क्षमता',
              icon: Layers,
            },
            {
              page: 2 as const,
              title: 'पृष्ठ 2: बंजर भूमि व नाला उपचार',
              subtitle: 'प्रस्तावित कार्य भाग 1 एवं 2',
              icon: Trees,
            },
            {
              page: 3 as const,
              title: 'पृष्ठ 3: खेती योग्य कार्य व हस्ताक्षर',
              subtitle: 'उपचार मापन एवं सत्यापन हस्ताक्षर',
              icon: Sprout,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activePage === tab.page;
            return (
              <button
                key={tab.page}
                type="button"
                onClick={() => setActivePage(tab.page)}
                className={`flex items-center gap-2.5 px-4 py-2.5 rounded-t-xl border-b-2 text-left transition-all ${
                  active
                    ? 'border-emerald-600 bg-emerald-50/70 text-emerald-900'
                    : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-600' : 'text-slate-400'}`} />
                <div>
                  <div className="text-xs font-bold leading-tight">{tab.title}</div>
                  <div className="text-[10px] text-slate-500">{tab.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {formError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* ==================== PAGE 1 ==================== */}
          {activePage === 1 && (
            <div className="space-y-6">
              {/* Strict Selection from Beneficiary Master */}
              <BeneficiarySearchSelect
                beneficiaries={beneficiaries}
                onSelect={handleBeneficiaryAutofill}
                selectedUniqueId={uniqueId}
                selectedName={farmerName}
                onClear={handleClearBeneficiary}
                geoFilter={projectGeo}
                label="पंजीकृत कृषक चयन (Required: Strictly from Beneficiary Master)"
                required
              />

              {/* Period Selection */}
              <DatePeriodPicker
                year={planYear}
                onChangeYear={handlePlanYearChange}
                month={planMonth}
                onChangeMonth={handlePlanMonthChange}
                date={planDate}
                onChangeDate={handlePlanDateChange}
                dateLabel="नियोजन दिनांक (Plan Date)"
                skipAutoSyncOnDateChange
              />

              {/* Farmer & Land Holding Header Fields */}
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-600" />
                    मूलभूत भूमि एवं कृषक विवरण
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    {uniqueId
                      ? beneficiaryLandRecords.length > 0
                        ? `${beneficiaryLandRecords.length} खसरा रिकॉर्ड Land Records से लिंक`
                        : 'इस कृषक के लिए कोई खसरा रिकॉर्ड नहीं मिला — मैनुअल दर्ज करें'
                      : 'सभी क्षेत्रफल हेक्टेयर (Ha) में दर्ज करें'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      कृषक का नाम <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={farmerName}
                      placeholder="ऊपर मास्टर सूची से कृषक चुनें"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-semibold text-sm cursor-not-allowed"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Family Unique ID (परिवार ID)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={familyUniqueId}
                      placeholder="मास्टर सूची से स्वतः भरा जाएगा"
                      className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50/70 text-indigo-800 font-mono font-semibold text-sm cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      किसान Unique ID <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={uniqueId}
                      placeholder="मास्टर सूची से स्वतः भरा जाएगा"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-mono text-sm cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      खसरा क्रं. (Khasra No.)
                    </label>
                    {beneficiaryLandRecords.length > 0 ? (
                      <select
                        value={selectedLandRecordId}
                        onChange={(e) => handleKhasraSelect(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                      >
                        <option value="">-- खसरा क्रं. चुनें --</option>
                        {beneficiaryLandRecords.map((lr) => {
                          const area =
                            toNum(lr.totalLandHoldingHa) > 0
                              ? toNum(lr.totalLandHoldingHa)
                              : toNum(lr.cultivableAreaHa);
                          return (
                            <option key={lr.id} value={lr.id}>
                              {lr.khasraNumber || 'Unnamed Khasra'} — {area.toFixed(2)} हे. (
                              {lr.ownershipType || 'Land'})
                            </option>
                          );
                        })}
                        {!selectedLandRecordId && khasraNo.trim() && (
                          <option value="__legacy__" disabled>
                            {khasraNo} (सहेजा गया)
                          </option>
                        )}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={khasraNo}
                        onChange={(e) => setKhasraNo(e.target.value)}
                        placeholder={
                          uniqueId
                            ? 'खसरा क्रं. दर्ज करें (उदा. 142/2)'
                            : 'पहले कृषक चुनें'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      1. सिंचित भूमि (हे.)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={irrigatedLandHa}
                      onChange={(e) => setIrrigatedLandHa(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      2. असिंचित भूमि (हे.)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={unirrigatedLandHa}
                      onChange={(e) => setUnirrigatedLandHa(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      3. बंजर भूमि (हे.)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={wastelandHa}
                      onChange={(e) => setWastelandHa(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-emerald-800 mb-1">
                      कुल रकबा / क्षेत्र (हेक्टेयर)
                    </label>
                    <select
                      value={
                        manualTotalArea !== ''
                          ? manualTotalArea
                          : computedSumAreaHa > 0
                            ? String(Number(computedSumAreaHa.toFixed(3)))
                            : ''
                      }
                      onChange={(e) => setManualTotalArea(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50/70 text-sm font-bold text-emerald-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                    >
                      <option value="">
                        {linkedLandRecord
                          ? '-- खसरा के अनुसार कुल रकबा चुनें --'
                          : beneficiaryLandRecords.length > 0
                            ? '-- पहले खसरा क्रं. चुनें --'
                            : '-- कुल रकबा चुनें --'}
                      </option>
                      {kulRakbaOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Section: वर्तमान में जमीन का उपयोग */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-emerald-600 pb-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      वर्तमान में जमीन का उपयोग — 1. खेती के अन्दर आने वाला क्षेत्र
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      मौसम के अनुसार फसल, क्षेत्रफल तथा अनाज/चारा उत्पादन दर्ज करें
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCultivationRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>पंक्ति जोड़ें</span>
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          मौसम
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          सिंचित या असिंचित
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          फसल का प्रकार
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          क्षेत्र (हेक्टर)
                        </th>
                        <th colSpan={2} className="px-3 py-1.5 text-center font-bold border-b border-r border-slate-200 bg-emerald-50/80 text-emerald-900">
                          उत्पादन
                        </th>
                        <th rowSpan={2} className="px-2 py-2.5 text-center font-bold w-10">
                          हटाएं
                        </th>
                      </tr>
                      <tr className="bg-emerald-50/40 text-slate-700 border-b border-slate-200">
                        <th className="px-3 py-1.5 text-left font-semibold border-r border-slate-200">
                          अनाज
                        </th>
                        <th className="px-3 py-1.5 text-left font-semibold border-r border-slate-200">
                          चारा
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {netPlanData.cultivationRows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="p-2 border-r border-slate-200 min-w-[110px]">
                            <select
                              value={row.season}
                              onChange={(e) => updateCultivationRow(row.id, 'season', e.target.value)}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              {seasonOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[120px]">
                            <select
                              value={row.irrigationType}
                              onChange={(e) => updateCultivationRow(row.id, 'irrigationType', e.target.value)}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              {irrigationOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[160px]">
                            <input
                              type="text"
                              value={row.cropType}
                              onChange={(e) => updateCultivationRow(row.id, 'cropType', e.target.value)}
                              placeholder="उदा. धान, गेहूँ, कोदो, चना"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[100px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.areaHa}
                              onChange={(e) => updateCultivationRow(row.id, 'areaHa', e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[120px]">
                            <input
                              type="text"
                              value={row.grainProduction}
                              onChange={(e) => updateCultivationRow(row.id, 'grainProduction', e.target.value)}
                              placeholder="क्विंटल / किग्रा"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[120px]">
                            <input
                              type="text"
                              value={row.fodderProduction}
                              onChange={(e) => updateCultivationRow(row.id, 'fodderProduction', e.target.value)}
                              placeholder="क्विंटल / बंडल"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeCultivationRow(row.id)}
                              disabled={netPlanData.cultivationRows.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title="पंक्ति हटाएं"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 2. बंजर जमीन क्षेत्र */}
                <div className="p-4 rounded-xl border border-amber-200/80 bg-amber-50/40 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs font-bold text-amber-950">
                      2. बंजर जमीन क्षेत्र (Wasteland Area Breakdown)
                    </h5>
                    <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-md">
                      कुल उप-योग: {wastelandBreakdownTotalHa.toFixed(2)} हे.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        (अ) चराई की जमीन (हे.)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={netPlanData.wastelandBreakdown.grazingLandHa}
                        onChange={(e) =>
                          setNetPlanData((prev) => ({
                            ...prev,
                            wastelandBreakdown: {
                              ...prev.wastelandBreakdown,
                              grazingLandHa: e.target.value,
                            },
                          }))
                        }
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        (ब) झाड़ियाँ (हे.)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={netPlanData.wastelandBreakdown.bushesLandHa}
                        onChange={(e) =>
                          setNetPlanData((prev) => ({
                            ...prev,
                            wastelandBreakdown: {
                              ...prev.wastelandBreakdown,
                              bushesLandHa: e.target.value,
                            },
                          }))
                        }
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        (स) पथरीली जमीन (हे.)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={netPlanData.wastelandBreakdown.stonyLandHa}
                        onChange={(e) =>
                          setNetPlanData((prev) => ({
                            ...prev,
                            wastelandBreakdown: {
                              ...prev.wastelandBreakdown,
                              stonyLandHa: e.target.value,
                            },
                          }))
                        }
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section: जमीन की क्षमता का वर्गीकरण, आवश्यक जानकारियाँ */}
              <div className="space-y-3">
                <div className="border-b-2 border-slate-800 pb-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    जमीन की क्षमता का वर्गीकरण, आवश्यक जानकारियाँ
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    सिंचित क्षेत्र, असिंचित क्षेत्र एवं बंजर भूमि के लिए ढलान, मिट्टी की गहराई, प्रकार और कटाव का चयन करें
                  </p>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-800 text-white">
                        <th className="px-4 py-2.5 text-left font-bold w-1/4 border-r border-slate-700">
                          आवश्यक जानकारी / मापदंड
                        </th>
                        <th className="px-4 py-2.5 text-left font-bold w-1/4 border-r border-slate-700">
                          सिंचित क्षेत्र
                        </th>
                        <th className="px-4 py-2.5 text-left font-bold w-1/4 border-r border-slate-700">
                          असिंचित क्षेत्र
                        </th>
                        <th className="px-4 py-2.5 text-left font-bold w-1/4">
                          बंजर भूमि
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {/* Row 1: क्षेत्र (हेक्टर) */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          क्षेत्र (हेक्टर)
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => (
                          <td key={colKey} className="p-2 border-r last:border-r-0 border-slate-200">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={netPlanData.landCapability[colKey].areaHa}
                              onChange={(e) => updateLandCapability(colKey, 'areaHa', e.target.value)}
                              placeholder="0.00 हे."
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                        ))}
                      </tr>

                      {/* Row 2: ढलान (%) */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          <div>ढलान (%)</div>
                          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                            0-1, 1-3, 3-5, 5-10, 10-15, 15-25, 25-33, &gt;33
                          </div>
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => (
                          <td key={colKey} className="p-2 border-r last:border-r-0 border-slate-200">
                            <select
                              value={netPlanData.landCapability[colKey].slopePct}
                              onChange={(e) => updateLandCapability(colKey, 'slopePct', e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">-- चुनें --</option>
                              {slopeOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}%
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      </tr>

                      {/* Row 3: मिट्टी की गहराई (से.मी.) */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          <div>मिट्टी की गहराई (से.मी.)</div>
                          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                            0-7.5, 7.5-22.5, 22.5-45, 45-90, &gt;90
                          </div>
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => (
                          <td key={colKey} className="p-2 border-r last:border-r-0 border-slate-200">
                            <select
                              value={netPlanData.landCapability[colKey].soilDepthCm}
                              onChange={(e) => updateLandCapability(colKey, 'soilDepthCm', e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">-- चुनें --</option>
                              {soilDepthOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt} से.मी.
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      </tr>

                      {/* Row 4: मिट्टी के प्रकार */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          <div>मिट्टी के प्रकार</div>
                          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                            काली, दोमट, रेतीली, सेहेरा, मुरमीली
                          </div>
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => (
                          <td key={colKey} className="p-2 border-r last:border-r-0 border-slate-200">
                            <select
                              value={netPlanData.landCapability[colKey].soilType}
                              onChange={(e) => updateLandCapability(colKey, 'soilType', e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">-- चुनें --</option>
                              {soilTypeOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      </tr>

                      {/* Row 5: कटाव की स्थिति */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          <div>कटाव की स्थिति</div>
                          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                            बिल्कुल नहीं, थोड़ी बहुत, साधारण, अधिक
                          </div>
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => (
                          <td key={colKey} className="p-2 border-r last:border-r-0 border-slate-200">
                            <select
                              value={netPlanData.landCapability[colKey].erosionStatus}
                              onChange={(e) => updateLandCapability(colKey, 'erosionStatus', e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">-- चुनें --</option>
                              {erosionOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==================== PAGE 2 ==================== */}
          {activePage === 2 && (
            <div className="space-y-8">
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 flex items-center gap-2.5">
                <Trees className="w-5 h-5 text-teal-700 shrink-0" />
                <div>
                  <h4 className="text-sm font-bold text-teal-950">
                    जमीन के उपयोग के अनुसार प्रस्तावित कार्य (भाग 1 एवं 2)
                  </h4>
                  <p className="text-[11px] text-teal-800">
                    बंजर भूमि उपचार, पौधरोपण एवं नाला उपचार के मापन व कुल घन खुदाई दर्ज करें
                  </p>
                </div>
              </div>

              {/* 1. बंजर भूमि पर होने वाले कार्य */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-emerald-600 pb-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    1. बंजर भूमि पर होने वाले कार्य
                  </h4>
                  <button
                    type="button"
                    onClick={addWastelandWorkRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>उपचार जोड़ें</span>
                  </button>
                </div>

                {/* Activity Checkboxes */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {WASTELAND_ACTIVITY_ITEMS.map((item) => {
                    const checked = netPlanData.wastelandActivities[item.key];
                    return (
                      <label
                        key={item.key}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition select-none ${
                          checked
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setNetPlanData((prev) => ({
                              ...prev,
                              wastelandActivities: {
                                ...prev.wastelandActivities,
                                [item.key]: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-xs">{item.label}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Wasteland Works Table */}
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th className="px-3 py-2.5 text-center font-bold border-r border-slate-200 w-12">
                          क्र.
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          उपचार
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          लम्बाई (मी.)
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          चौड़ाई (मी.)
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          ऊँचाई (मी.)
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          पौधों की संख्या
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          पौधों का प्रकार
                        </th>
                        <th className="px-2 py-2.5 text-center font-bold w-10">हटाएं</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {netPlanData.wastelandWorks.map((row, index) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 text-center font-bold text-slate-500 border-r border-slate-200">
                            {index + 1}
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[170px]">
                            <input
                              type="text"
                              value={row.treatment}
                              onChange={(e) => updateWastelandWorkRow(row.id, 'treatment', e.target.value)}
                              placeholder="उदा. CCT, WAT, गड्ढे"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[90px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.lengthM}
                              onChange={(e) => updateWastelandWorkRow(row.id, 'lengthM', e.target.value)}
                              placeholder="0.0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[90px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.widthM}
                              onChange={(e) => updateWastelandWorkRow(row.id, 'widthM', e.target.value)}
                              placeholder="0.0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[90px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.heightM}
                              onChange={(e) => updateWastelandWorkRow(row.id, 'heightM', e.target.value)}
                              placeholder="0.0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[100px]">
                            <input
                              type="number"
                              min="0"
                              value={row.plantCount}
                              onChange={(e) => updateWastelandWorkRow(row.id, 'plantCount', e.target.value)}
                              placeholder="0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[150px]">
                            <input
                              type="text"
                              value={row.plantType}
                              onChange={(e) => updateWastelandWorkRow(row.id, 'plantType', e.target.value)}
                              placeholder="उदा. आम, आंवला, बांस"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeWastelandWorkRow(row.id)}
                              disabled={netPlanData.wastelandWorks.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title="पंक्ति हटाएं"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2. नाला उपचार */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-sky-600 pb-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Waves className="w-4 h-4 text-sky-600" />
                      2. नाला उपचार (Drainage Line / Nala Treatment)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      लम्बाई, चौड़ाई और औसत ऊँचाई दर्ज करने पर कुल घन खुदाई (L × W × H) स्वतः गणना होगी (आवश्यक होने पर संपादन योग्य)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addNalaWorkRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>नाला उपचार जोड़ें</span>
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th className="px-3 py-2.5 text-center font-bold border-r border-slate-200 w-12">
                          क्र.
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          उपचार का प्रकार
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          लम्बाई (मी.)
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          चौड़ाई (मी.)
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          ऊँचाई (मी.) (सभी ऊँचाईयों का औसत)
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200 bg-sky-50/70 text-sky-900">
                          जमीन पर कुल घन खुदाई
                        </th>
                        <th className="px-2 py-2.5 text-center font-bold w-10">हटाएं</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {netPlanData.nalaWorks.map((row, index) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 text-center font-bold text-slate-500 border-r border-slate-200">
                            {index + 1}
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[180px]">
                            <input
                              type="text"
                              value={row.treatmentType}
                              onChange={(e) => updateNalaWorkRow(row.id, 'treatmentType', e.target.value)}
                              placeholder="उदा. लूज बोल्डर, गैबियन, मिट्टी बांध"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-sky-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[95px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.lengthM}
                              onChange={(e) => updateNalaWorkRow(row.id, 'lengthM', e.target.value)}
                              placeholder="0.0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-sky-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[95px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.widthM}
                              onChange={(e) => updateNalaWorkRow(row.id, 'widthM', e.target.value)}
                              placeholder="0.0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-sky-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[120px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.avgHeightM}
                              onChange={(e) => updateNalaWorkRow(row.id, 'avgHeightM', e.target.value)}
                              placeholder="0.0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-sky-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[130px] bg-sky-50/30">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.totalEarthworkCum}
                              onChange={(e) => updateNalaWorkRow(row.id, 'totalEarthworkCum', e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2 py-1.5 rounded border border-sky-300 bg-white font-semibold text-sky-900 text-xs focus:ring-1 focus:ring-sky-500 outline-none"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeNalaWorkRow(row.id)}
                              disabled={netPlanData.nalaWorks.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title="पंक्ति हटाएं"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-sky-50 border-t border-sky-200 font-bold text-sky-950">
                        <td colSpan={5} className="px-4 py-2 text-right">
                          कुल घन खुदाई योग (Total Earthwork):
                        </td>
                        <td className="px-3 py-2 text-left">{totalNalaEarthworkCum.toFixed(2)} घन मी.</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==================== PAGE 3 ==================== */}
          {activePage === 3 && (
            <div className="space-y-8">
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-emerald-600 pb-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      3. खेती योग्य जमीन में होने वाले कार्य
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      प्रस्तावित फसल प्रणाली चुनें तथा मेड़बंदी/उपचारों का विस्तृत मापन एवं पौधरोपण विवरण दर्ज करें
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCultivableWorkRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>उपचार जोड़ें</span>
                  </button>
                </div>

                {/* Cultivable Activity Checkboxes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {CULTIVABLE_ACTIVITY_ITEMS.map((item) => {
                    const checked = netPlanData.cultivableActivities[item.key];
                    return (
                      <label
                        key={item.key}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition select-none ${
                          checked
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setNetPlanData((prev) => ({
                              ...prev,
                              cultivableActivities: {
                                ...prev.cultivableActivities,
                                [item.key]: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-xs">{item.label}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Cultivable Works Table with Grouped Header */}
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          सिंचित / असिंचित
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          उपचार का प्रकार
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          बाँध क्रमांक
                        </th>
                        <th
                          colSpan={4}
                          className="px-3 py-1.5 text-center font-bold border-b border-r border-slate-200 bg-emerald-50/80 text-emerald-900"
                        >
                          उपचारों का मापन
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          पौधों का प्रकार एवं संख्या
                        </th>
                        <th rowSpan={2} className="px-2 py-2.5 text-center font-bold w-10">
                          हटाएं
                        </th>
                      </tr>
                      <tr className="bg-emerald-50/40 text-slate-700 border-b border-slate-200">
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          प्रस्तावित लंबाई
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          वर्तमान (चौ.ग.ऊ.)
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          प्रस्तावित (चौ.ग.ऊ.)
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          निकास
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {netPlanData.cultivableWorks.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="p-2 border-r border-slate-200 min-w-[110px]">
                            <select
                              value={row.irrigationType}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'irrigationType', e.target.value)
                              }
                              className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="सिंचित">सिंचित</option>
                              <option value="असिंचित">असिंचित</option>
                              <option value="दोनों">दोनों</option>
                            </select>
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[160px]">
                            <input
                              type="text"
                              value={row.treatmentType}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'treatmentType', e.target.value)
                              }
                              placeholder="उदा. फार्म बंड, खेत तालाब"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[90px]">
                            <input
                              type="text"
                              value={row.bundNo}
                              onChange={(e) => updateCultivableWorkRow(row.id, 'bundNo', e.target.value)}
                              placeholder="B-01"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[100px]">
                            <input
                              type="text"
                              value={row.proposedLength}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'proposedLength', e.target.value)
                              }
                              placeholder="मी."
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[125px]">
                            <input
                              type="text"
                              value={row.currentDimensions}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'currentDimensions', e.target.value)
                              }
                              placeholder="चौ. × ग. × ऊ."
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[125px]">
                            <input
                              type="text"
                              value={row.proposedDimensions}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'proposedDimensions', e.target.value)
                              }
                              placeholder="चौ. × ग. × ऊ."
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[95px]">
                            <input
                              type="text"
                              value={row.outlet}
                              onChange={(e) => updateCultivableWorkRow(row.id, 'outlet', e.target.value)}
                              placeholder="पत्थर/पाइप"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[160px]">
                            <input
                              type="text"
                              value={row.plantTypeAndCount}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'plantTypeAndCount', e.target.value)
                              }
                              placeholder="उदा. आम (15), अमरूद (10)"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeCultivableWorkRow(row.id)}
                              disabled={netPlanData.cultivableWorks.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title="पंक्ति हटाएं"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Motto Quote from PDF */}
              <div className="py-3.5 px-5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-center">
                <p className="text-sm font-bold text-emerald-900 tracking-wide">
                  &ldquo;अपने ज्ञान का उपयोग कीजिए, अपनी मिट्टी के लिए&rdquo;
                </p>
              </div>

              {/* Signatures Section */}
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                <h4 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2">
                  हस्ताक्षर एवं सत्यापन विवरण (Signatures / Verification)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      किसान दंपत्ति के हस्ताक्षर (नाम)
                    </label>
                    <input
                      type="text"
                      value={netPlanData.signatures.farmerCouple}
                      onChange={(e) =>
                        setNetPlanData((prev) => ({
                          ...prev,
                          signatures: { ...prev.signatures, farmerCouple: e.target.value },
                        }))
                      }
                      placeholder="किसान दंपत्ति का नाम"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      तकनीकी कार्यकर्ता के हस्ताक्षर (नाम)
                    </label>
                    <input
                      type="text"
                      value={netPlanData.signatures.technicalWorker}
                      onChange={(e) =>
                        setNetPlanData((prev) => ({
                          ...prev,
                          signatures: { ...prev.signatures, technicalWorker: e.target.value },
                        }))
                      }
                      placeholder="तकनीकी कार्यकर्ता का नाम"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      वसुंधरा सेवक के हस्ताक्षर (नाम)
                    </label>
                    <input
                      type="text"
                      value={netPlanData.signatures.vasundharaSevak}
                      onChange={(e) =>
                        setNetPlanData((prev) => ({
                          ...prev,
                          signatures: { ...prev.signatures, vasundharaSevak: e.target.value },
                        }))
                      }
                      placeholder="वसुंधरा सेवक का नाम"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      सामुदायिक संगठक के हस्ताक्षर (नाम)
                    </label>
                    <input
                      type="text"
                      value={netPlanData.signatures.communityOrganizer}
                      onChange={(e) =>
                        setNetPlanData((prev) => ({
                          ...prev,
                          signatures: { ...prev.signatures, communityOrganizer: e.target.value },
                        }))
                      }
                      placeholder="सामुदायिक संगठक का नाम"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Form Footer Navigation & Submit Bar */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {activePage > 1 && (
                <button
                  type="button"
                  onClick={() => setActivePage((p) => (p === 3 ? 2 : 1))}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>पिछला पृष्ठ</span>
                </button>
              )}
              {activePage < 3 && (
                <button
                  type="button"
                  onClick={() => setActivePage((p) => (p === 1 ? 2 : 3))}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <span>अगला पृष्ठ (पृष्ठ {activePage + 1})</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold transition"
                >
                  रद्द करें (Cancel Edit)
                </button>
              )}
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>
                  {editingId
                    ? 'भूमि नियोजन पत्रिका अपडेट करें (Update)'
                    : 'भूमि नियोजन पत्रिका सहेजें (Save to Cloud)'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
      )}

      {/* Saved Net Plans Registry Table */}
      {!hideSummaryTable && (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              सहेजी गई भूमि नियोजन पत्रिकाएँ (Saved Net Plans)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              कुल {filteredRecords.length} प्रविष्टियाँ Cloud Database में सुरक्षित हैं
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="कृषक, गाँव या खसरा खोजें..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 outline-none w-52"
              />
            </div>

            <select
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="ALL">सभी गाँव</option>
              {Array.from(
                new Set([
                  ...allVillages,
                  ...netPlans.map((r) => (r.village || '').trim()).filter(Boolean),
                ])
              )
                .sort((a, b) => a.localeCompare(b))
                .map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
            </select>

            <button
              type="button"
              onClick={handleExportNetPlansCSV}
              disabled={filteredRecords.length === 0}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white text-xs font-semibold transition flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-4 py-3 font-bold">गाँव / दिनांक</th>
                <th className="px-4 py-3 font-bold">कृषक का नाम / खसरा क्रं.</th>
                <th className="px-4 py-3 font-bold">कुल क्षेत्र (हे.)</th>
                <th className="px-4 py-3 font-bold">भूमि विवरण (सिं. / असिं. / बंजर)</th>
                <th className="px-4 py-3 font-bold">प्रस्तावित कार्य सारांश</th>
                <th className="px-4 py-3 font-bold text-right">कार्रवाई</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                    अभी कोई भूमि नियोजन पत्रिका दर्ज नहीं की गई है। ऊपर दिए गए प्रपत्र को भरकर सहेजें।
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const data = normalizeNetPlanData(rec.netPlanData);
                  const wCount = data.wastelandWorks.filter((r) => r.treatment.trim()).length;
                  const nCount = data.nalaWorks.filter((r) => r.treatmentType.trim()).length;
                  const cCount = data.cultivableWorks.filter((r) => r.treatmentType.trim()).length;
                  const earthwork = data.nalaWorks.reduce(
                    (acc, r) => acc + toNum(r.totalEarthworkCum),
                    0
                  );
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{rec.village}</div>
                        <div className="text-[11px] text-slate-500">{rec.planDate || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{rec.farmerName}</div>
                        <div className="text-[11px] text-slate-500">
                          खसरा: <span className="font-medium text-slate-700">{rec.khasraNo || '—'}</span>
                          {data.familyUniqueId ? ` · Family ID: ${data.familyUniqueId}` : ''}
                          {rec.uniqueId ? ` · ID: ${rec.uniqueId}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {Number(rec.totalAreaHa || 0).toFixed(2)} हे.
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <span>सिंचित: {Number(rec.irrigatedLandHa || 0).toFixed(2)}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span>असिंचित: {Number(rec.unirrigatedLandHa || 0).toFixed(2)}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span>बंजर: {Number(rec.wastelandHa || 0).toFixed(2)}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold">
                            बंजर: {wCount}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold">
                            नाला: {nCount} ({earthwork.toFixed(1)} m³)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                            खेती: {cCount}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingRecord(rec)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                            title="पूरा विवरण देखें"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLoadForEdit(rec)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition"
                            title="संपादित करें"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(rec)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition"
                            title="हटाएं"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* View Full Record Modal */}
      {viewingRecord && (() => {
        const d = normalizeNetPlanData(viewingRecord.netPlanData);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 bg-emerald-900 text-white flex items-center justify-between">
                <div>
                  <h4 className="text-base font-bold">
                    भूमि नियोजन पत्रिका — {viewingRecord.farmerName} ({viewingRecord.village})
                  </h4>
                  <p className="text-xs text-emerald-200 mt-0.5">
                    {d.familyUniqueId ? `Family ID: ${d.familyUniqueId} · ` : ''}खसरा क्रं.: {viewingRecord.khasraNo || '—'} · दिनांक: {viewingRecord.planDate || '—'} · कुल क्षेत्र: {Number(viewingRecord.totalAreaHa || 0).toFixed(2)} हे.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingRecord(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5 text-xs">
                {/* Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-semibold">कुल क्षेत्र</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{viewingRecord.totalAreaHa} हे.</div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-[10px] text-emerald-700 font-semibold">सिंचित भूमि</div>
                    <div className="text-sm font-bold text-emerald-900 mt-0.5">{viewingRecord.irrigatedLandHa} हे.</div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-[10px] text-amber-700 font-semibold">असिंचित भूमि</div>
                    <div className="text-sm font-bold text-amber-900 mt-0.5">{viewingRecord.unirrigatedLandHa} हे.</div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                    <div className="text-[10px] text-rose-700 font-semibold">बंजर भूमि</div>
                    <div className="text-sm font-bold text-rose-900 mt-0.5">{viewingRecord.wastelandHa} हे.</div>
                  </div>
                </div>

                {/* Page 1: Cultivation & Land Capability */}
                <div>
                  <h5 className="font-bold text-slate-800 mb-2">1. खेती के अन्दर आने वाला क्षेत्र</h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">मौसम</th>
                          <th className="px-3 py-2 text-left">सिंचित/असिंचित</th>
                          <th className="px-3 py-2 text-left">फसल का प्रकार</th>
                          <th className="px-3 py-2 text-left">क्षेत्र (हे.)</th>
                          <th className="px-3 py-2 text-left">अनाज</th>
                          <th className="px-3 py-2 text-left">चारा</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.cultivationRows.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{r.season || '—'}</td>
                            <td className="px-3 py-1.5">{r.irrigationType || '—'}</td>
                            <td className="px-3 py-1.5">{r.cropType || '—'}</td>
                            <td className="px-3 py-1.5">{r.areaHa || '—'}</td>
                            <td className="px-3 py-1.5">{r.grainProduction || '—'}</td>
                            <td className="px-3 py-1.5">{r.fodderProduction || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-2 text-[11px] text-slate-600">
                    <strong>बंजर जमीन विवरण:</strong> चराई: {d.wastelandBreakdown.grazingLandHa || '0'} हे. · झाड़ियाँ:{' '}
                    {d.wastelandBreakdown.bushesLandHa || '0'} हे. · पथरीली: {d.wastelandBreakdown.stonyLandHa || '0'} हे.
                  </div>
                </div>

                <div>
                  <h5 className="font-bold text-slate-800 mb-2">जमीन की क्षमता का वर्गीकरण</h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">मापदंड</th>
                          <th className="px-3 py-2 text-left">सिंचित क्षेत्र</th>
                          <th className="px-3 py-2 text-left">असिंचित क्षेत्र</th>
                          <th className="px-3 py-2 text-left">बंजर भूमि</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">क्षेत्र (हेक्टर)</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.areaHa || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.areaHa || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.areaHa || '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">ढलान (%)</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.slopePct || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.slopePct || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.slopePct || '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">मिट्टी की गहराई (से.मी.)</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.soilDepthCm || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.soilDepthCm || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.soilDepthCm || '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">मिट्टी के प्रकार</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.soilType || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.soilType || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.soilType || '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">कटाव की स्थिति</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.erosionStatus || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.erosionStatus || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.erosionStatus || '—'}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Page 2: Wasteland & Nala Works */}
                <div className="space-y-3">
                  <h5 className="font-bold text-slate-800">
                    प्रस्तावित कार्य — बंजर भूमि ({WASTELAND_ACTIVITY_ITEMS.filter((i) => d.wastelandActivities[i.key]).map((i) => i.label).join(', ') || 'कोई चयन नहीं'})
                  </h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">क्र.</th>
                          <th className="px-3 py-2 text-left">उपचार</th>
                          <th className="px-3 py-2 text-left">ल. × चौ. × ऊ. (मी.)</th>
                          <th className="px-3 py-2 text-left">पौधे (संख्या / प्रकार)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.wastelandWorks.map((r, idx) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{idx + 1}</td>
                            <td className="px-3 py-1.5">{r.treatment || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.lengthM || '0'} × {r.widthM || '0'} × {r.heightM || '0'}
                            </td>
                            <td className="px-3 py-1.5">
                              {r.plantCount || '0'} ({r.plantType || '—'})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <h5 className="font-bold text-slate-800 pt-1">नाला उपचार</h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">क्र.</th>
                          <th className="px-3 py-2 text-left">उपचार का प्रकार</th>
                          <th className="px-3 py-2 text-left">ल. × चौ. × औसत ऊ.</th>
                          <th className="px-3 py-2 text-left">कुल घन खुदाई</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.nalaWorks.map((r, idx) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{idx + 1}</td>
                            <td className="px-3 py-1.5">{r.treatmentType || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.lengthM || '0'} × {r.widthM || '0'} × {r.avgHeightM || '0'}
                            </td>
                            <td className="px-3 py-1.5 font-semibold text-sky-800">
                              {r.totalEarthworkCum || '0'} घन मी.
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Page 3: Cultivable Works & Signatures */}
                <div className="space-y-3">
                  <h5 className="font-bold text-slate-800">
                    खेती योग्य जमीन में कार्य ({CULTIVABLE_ACTIVITY_ITEMS.filter((i) => d.cultivableActivities[i.key]).map((i) => i.label).join(', ') || 'कोई चयन नहीं'})
                  </h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">सिं./असिं.</th>
                          <th className="px-3 py-2 text-left">उपचार</th>
                          <th className="px-3 py-2 text-left">बाँध क्र.</th>
                          <th className="px-3 py-2 text-left">प्रस्तावित ल.</th>
                          <th className="px-3 py-2 text-left">वर्तमान / प्रस्तावित (चौ.ग.ऊ.)</th>
                          <th className="px-3 py-2 text-left">निकास</th>
                          <th className="px-3 py-2 text-left">पौधे</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.cultivableWorks.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{r.irrigationType || '—'}</td>
                            <td className="px-3 py-1.5">{r.treatmentType || '—'}</td>
                            <td className="px-3 py-1.5">{r.bundNo || '—'}</td>
                            <td className="px-3 py-1.5">{r.proposedLength || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.currentDimensions || '—'} / {r.proposedDimensions || '—'}
                            </td>
                            <td className="px-3 py-1.5">{r.outlet || '—'}</td>
                            <td className="px-3 py-1.5">{r.plantTypeAndCount || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <span className="text-[10px] text-slate-500 block">किसान दंपत्ति</span>
                      <span className="font-bold text-slate-800">{d.signatures.farmerCouple || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">तकनीकी कार्यकर्ता</span>
                      <span className="font-bold text-slate-800">{d.signatures.technicalWorker || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">वसुंधरा सेवक</span>
                      <span className="font-bold text-slate-800">{d.signatures.vasundharaSevak || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">सामुदायिक संगठक</span>
                      <span className="font-bold text-slate-800">{d.signatures.communityOrganizer || '—'}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rec = viewingRecord;
                    setViewingRecord(null);
                    handleLoadForEdit(rec);
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>संपादित करें (Edit)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingRecord(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                >
                  बंद करें (Close)
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Inline Delete Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  भूमि नियोजन पत्रिका हटाएं?
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  क्या आप वाकई <strong>{pendingDelete.farmerName}</strong> ({pendingDelete.village}, खसरा:{' '}
                  {pendingDelete.khasraNo || '—'}) का यह रिकॉर्ड Cloud Database से स्थायी रूप से हटाना चाहते हैं?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
              >
                रद्द करें
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = pendingDelete.id;
                  setPendingDelete(null);
                  if (editingId === id) resetForm();
                  onDelete(id);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>हाँ, हटाएं</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
