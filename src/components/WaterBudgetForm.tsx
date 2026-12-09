/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  type CropWaterRow,
  type DrinkingWaterRow,
  type Form9WaterBudgetRecord,
  type NonAgriEtRow,
  type VillageType,
  type WaterBudgetData,
  type WaterImportRow,
  type WaterStructureRow,
} from '../types';
import { generateId } from '../utils';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import RecordDetailModal from './RecordDetailModal';
import {
  ProjectGeoLinkSelector,
  DatePeriodPicker,
  ManagedDropdown,
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ProjectGeoSelection,
  MONTH_OPTIONS,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  Droplets,
  Plus,
  Trash2,
  Check,
  AlertCircle,
  Download,
  Edit2,
  Eye,
  Lock,
  X,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Save,
} from 'lucide-react';

interface WaterBudgetFormProps {
  waterBudgets: Form9WaterBudgetRecord[];
  onAdd: (r: Form9WaterBudgetRecord) => void;
  onUpdate: (r: Form9WaterBudgetRecord) => void;
  onDelete: (id: string) => void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form9WaterBudgetRecord | null;
  onClearExternalEdit?: () => void;
}

function n(val: string | number | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const parsed = Number(String(val).trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function fmt(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '—';
  return val.toFixed(decimals);
}

function makeCropRow(
  id: string,
  cropName: string,
  rainfedReqPerHa: string,
  floodReqPerHa?: string
): CropWaterRow {
  return {
    id,
    cropName,
    rainfedAreaHa: '',
    rainfedReqPerHa,
    floodAreaHa: '',
    floodReqPerHa: floodReqPerHa ?? rainfedReqPerHa,
    microAreaHa: '',
  };
}

// Clean template containing ONLY structure names and standard formula constants (zero village sample values)
function createBlankBudgetData(): WaterBudgetData {
  return {
    soilMoisturePct: '30',
    groundwaterPct: '10',
    structures: [
      { id: 's1', name: 'सी सी टी (0.024 करोड़ ली / हे)', rateHint: 0.024, countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '50' },
      { id: 's2', name: 'WAT / सी सी टी (0.028 करोड़ ली / हे)', rateHint: 0.028, countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '50' },
      { id: 's3', name: 'मेढ़बंधान (0.046 करोड़ ली / हे)', rateHint: 0.046, countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '50' },
      { id: 's4', name: 'मजगी (0.15 करोड़ ली / हे)', rateHint: 0.15, countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '50' },
      { id: 's5', name: 'खेत तालाब', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '50' },
      { id: 's6', name: 'मिट्टी का बांध', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '30' },
      { id: 's7', name: 'चेक डैम', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '30' },
      { id: 's8', name: 'नाला गहरीकरण', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '30' },
      { id: 's9', name: 'गांव का तालाब', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '30' },
      { id: 's10', name: 'सिंचाई तालाब (सूक्ष्म एवं लघु सिंचाई विभाग)', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '30' },
      { id: 's11', name: 'वन तालाब', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '30' },
      { id: 's12', name: 'अन्य', countOrHa: '', totalCapacityCrL: '', actualStorageCrL: '', fillingsCount: '', evaporationPct: '30' },
    ],
    imports: [
      { id: 'imp1', source: 'नहर (कैनाल)', pumpCount: '', dischargeLph: '', daysPerYear: '', hoursPerDay: '' },
      { id: 'imp2', source: 'बाँध / तालाब', pumpCount: '', dischargeLph: '', daysPerYear: '', hoursPerDay: '' },
      { id: 'imp3', source: 'नदी', pumpCount: '', dischargeLph: '', daysPerYear: '', hoursPerDay: '' },
    ],
    drinking: [
      { id: 'd1', usage: 'मनुष्य (Humans)', count: '', dailyNeedLiters: '55', days: '365' },
      { id: 'd2', usage: 'बड़े जानवर (बैल, गाय, भैंस, आदि)', count: '', dailyNeedLiters: '35', days: '365' },
      { id: 'd3', usage: 'छोटे जानवर (बकरी, भेड़, आदि)', count: '', dailyNeedLiters: '5', days: '365' },
      { id: 'd4', usage: 'मुर्गियों की संख्या (Poultry)', count: '', dailyNeedLiters: '2', days: '365' },
      { id: 'd5', usage: 'सार्वजनिक स्थानों का उपयोग (भवन निर्माण, स्कूल, कॉलेज, होटल आदि)', count: '', dailyNeedLiters: '10', days: '365' },
    ],
    nonAgriEt: [
      { id: 'et1', landType: 'बंजर भूमि / गैर-कृषि', areaHa: '', etMm: '50' },
      { id: 'et2', landType: 'घास / चरागाह', areaHa: '', etMm: '200' },
      { id: 'et3', landType: 'वनक्षेत्र / घने जंगल', areaHa: '', etMm: '800' },
    ],
    kharifMajor: [
      makeCropRow('km1', 'बाजरा', '0.33'),
      makeCropRow('km2', 'जवार', '0.40'),
      makeCropRow('km3', 'मक्का', '0.45'),
      makeCropRow('km4', 'मूंग', '0.30'),
      makeCropRow('km5', 'उड़द', '0.33'),
      makeCropRow('km6', 'सोयाबीन', '0.40'),
      makeCropRow('km7', 'मूँगफली', '0.50'),
      makeCropRow('km8', 'सूरजमुखी', '0.40'),
      makeCropRow('km9', 'धान', '1.60'),
      makeCropRow('km10', 'चारे की फसल', '0.80'),
      makeCropRow('km11', 'कोदो', '0.30'),
      makeCropRow('km12', 'कुटकी', '0.30'),
    ],
    kharifVegetables: [
      makeCropRow('kv1', 'करेला (Karela)', '0.55'),
      makeCropRow('kv2', 'टमाटर', '0.65'),
      makeCropRow('kv3', 'मिर्च', '0.85'),
      makeCropRow('kv4', 'बैंगन', '0.80'),
      makeCropRow('kv5', 'बंदगोभी', '0.60'),
      makeCropRow('kv6', 'आलू', '0.60'),
      makeCropRow('kv7', 'भिंडी', '0.50'),
    ],
    kharifBiSeasonal: [
      makeCropRow('kb1', 'अरहर', '0.60'),
      makeCropRow('kb2', 'अदरक / हल्दी', '1.20', '1.10'),
    ],
    kharifPerennial: [
      makeCropRow('kp1', 'गन्ना', '2.00'),
      makeCropRow('kp2', 'अनार', '1.20'),
      makeCropRow('kp3', 'आम', '1.40'),
      makeCropRow('kp4', 'सीताफल', '1.20'),
      makeCropRow('kp5', 'नारियल', '1.50'),
    ],
    rabiMajor: [
      makeCropRow('rm1', 'जवार', '0.45'),
      makeCropRow('rm2', 'चने', '0.35'),
      makeCropRow('rm3', 'गेहूँ', '0.52'),
      makeCropRow('rm4', 'मक्का', '0.35'),
      makeCropRow('rm5', 'बटरी (Batri)', '0.50'),
      makeCropRow('rm6', 'मसूर (Masur)', '0.40'),
      makeCropRow('rm7', 'चारे की फसल', '0.80'),
      makeCropRow('rm8', 'तिलहन', '0.45'),
    ],
    rabiVegetables: [
      makeCropRow('rv1', 'प्याज', '0.65'),
      makeCropRow('rv2', 'मिर्च', '1.00'),
      makeCropRow('rv3', 'बैंगन', '1.00'),
      makeCropRow('rv4', 'टमाटर', '0.75'),
      makeCropRow('rv5', 'आलू', '0.60'),
      makeCropRow('rv6', 'भिंडी', '0.70'),
      makeCropRow('rv7', 'गवार', '0.60'),
      makeCropRow('rv8', 'लौकी', '0.60'),
      makeCropRow('rv9', 'बरबटी', '0.30'),
    ],
    summerCrops: [
      makeCropRow('sc1', 'प्याज', '0.65'),
      makeCropRow('sc2', 'सब्जियाँ (Vegetables)', '0.70', '0.33'),
      makeCropRow('sc3', 'उड़द', '0.33'),
      makeCropRow('sc4', 'मूँगफली', '0.65'),
      makeCropRow('sc5', 'चारे की फसल', '0.80'),
    ],
  };
}

// Enforce that EVERY pre-provided standard constant in the Water Budget template
// remains strictly immutable for ALL user roles (including Admin).
function enforceFixedTemplateValues(raw: WaterBudgetData): WaterBudgetData {
  const tpl = createBlankBudgetData();

  const mergeCrops = (tplRows: CropWaterRow[], userRows?: CropWaterRow[]): CropWaterRow[] => {
    const incoming = Array.isArray(userRows) ? userRows : [];
    const byId = new Map(incoming.map((r) => [r.id, r]));
    const lockedBase = tplRows.map((tr) => {
      const existing = byId.get(tr.id);
      return {
        ...tr,
        rainfedAreaHa: existing?.rainfedAreaHa ?? '',
        floodAreaHa: existing?.floodAreaHa ?? '',
        microAreaHa: existing?.microAreaHa ?? '',
        // Always lock pre-provided cropName, rainfedReqPerHa, floodReqPerHa
        cropName: tr.cropName,
        rainfedReqPerHa: tr.rainfedReqPerHa,
        floodReqPerHa: tr.floodReqPerHa,
      };
    });
    const customRows = incoming.filter((r) => r.id.startsWith('custom_'));
    return [...lockedBase, ...customRows];
  };

  return {
    soilMoisturePct: tpl.soilMoisturePct,
    groundwaterPct: tpl.groundwaterPct,
    structures: tpl.structures.map((ts) => {
      const ex = (raw.structures || []).find((s) => s.id === ts.id);
      return {
        ...ts,
        countOrHa: ex?.countOrHa ?? '',
        totalCapacityCrL: ex?.totalCapacityCrL ?? '',
        actualStorageCrL: ex?.actualStorageCrL ?? '',
        fillingsCount: ex?.fillingsCount ?? '',
        // Always lock name, rateHint, evaporationPct
        name: ts.name,
        rateHint: ts.rateHint,
        evaporationPct: ts.evaporationPct,
      };
    }),
    imports: tpl.imports.map((ti) => {
      const ex = (raw.imports || []).find((i) => i.id === ti.id);
      return {
        ...ti,
        pumpCount: ex?.pumpCount ?? '',
        dischargeLph: ex?.dischargeLph ?? '',
        daysPerYear: ex?.daysPerYear ?? '',
        hoursPerDay: ex?.hoursPerDay ?? '',
        // Always lock source label
        source: ti.source,
      };
    }),
    drinking: tpl.drinking.map((td) => {
      const ex = (raw.drinking || []).find((d) => d.id === td.id);
      return {
        ...td,
        count: ex?.count ?? '',
        // Always lock usage, dailyNeedLiters, days
        usage: td.usage,
        dailyNeedLiters: td.dailyNeedLiters,
        days: td.days,
      };
    }),
    nonAgriEt: tpl.nonAgriEt.map((te) => {
      const ex = (raw.nonAgriEt || []).find((e) => e.id === te.id);
      return {
        ...te,
        areaHa: ex?.areaHa ?? '',
        // Always lock landType and etMm
        landType: te.landType,
        etMm: te.etMm,
      };
    }),
    kharifMajor: mergeCrops(tpl.kharifMajor, raw.kharifMajor),
    kharifVegetables: mergeCrops(tpl.kharifVegetables, raw.kharifVegetables),
    kharifBiSeasonal: mergeCrops(tpl.kharifBiSeasonal, raw.kharifBiSeasonal),
    kharifPerennial: mergeCrops(tpl.kharifPerennial, raw.kharifPerennial),
    rabiMajor: mergeCrops(tpl.rabiMajor, raw.rabiMajor),
    rabiVegetables: mergeCrops(tpl.rabiVegetables, raw.rabiVegetables),
    summerCrops: mergeCrops(tpl.summerCrops, raw.summerCrops),
  };
}

function calcCropRow(row: CropWaterRow) {
  const rainfedArea = n(row.rainfedAreaHa);
  const rainfedReq = n(row.rainfedReqPerHa);
  const rainfedWater = rainfedArea * rainfedReq;

  const floodArea = n(row.floodAreaHa);
  const floodReq = n(row.floodReqPerHa);
  const floodWater = floodArea * floodReq;

  const microArea = n(row.microAreaHa);
  const microReq = floodReq * 0.6;
  const microWater = microArea * microReq;

  const totalArea = rainfedArea + floodArea + microArea;
  const totalWater = rainfedWater + floodWater + microWater;

  return {
    totalArea,
    rainfedWater,
    floodWater,
    microReq,
    microWater,
    totalWater,
  };
}

function sumCropSection(rows: CropWaterRow[]): number {
  return rows.reduce((sum, r) => sum + calcCropRow(r).totalWater, 0);
}

const SECTION_TABS = [
  { id: 'all', label: 'All Sections (पूरा फॉर्म)' },
  { id: 'supply', label: '1–3. जल उपलब्धता (Supply)' },
  { id: 'noncrop', label: '4. पीने व वाष्पीकरण (Non-Crop)' },
  { id: 'kharif', label: '5. खरीफ फसलें (Kharif)' },
  { id: 'rabi', label: '6. रबी व गर्मी (Rabi & Summer)' },
  { id: 'summary', label: 'निष्कर्ष (Conclusion)' },
] as const;

type TabId = (typeof SECTION_TABS)[number]['id'];

export default function WaterBudgetForm({
  waterBudgets,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: WaterBudgetFormProps) {
  const { allVillages } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [village, setVillage] = useState<VillageType>('');
  const [budgetYear, setBudgetYear] = useState<string>('');
  const [budgetMonth, setBudgetMonth] = useState<string>('');
  const [entryDate, setEntryDate] = useState<string>('');
  const [villageAreaHa, setVillageAreaHa] = useState('');
  const [rainfallMm, setRainfallMm] = useState('');
  const [budget, setBudget] = useState<WaterBudgetData>(() => createBlankBudgetData());

  const [activeTab, setActiveTab] = useState<TabId>('all');
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form9WaterBudgetRecord | null>(null);

  const monthYear = `${budgetMonth} ${budgetYear}`.trim();

  // Live Formula Engine (mirrors exact spreadsheet formulas)
  const calc = useMemo(() => {
    // 1. Total Rainfall Water = (Area_ha * Rainfall_mm) / 1000
    const area = n(villageAreaHa);
    const rain = n(rainfallMm);
    const totalRainfallWater = (area * rain) / 1000;

    // 2. Soil Moisture (30%) + Natural Groundwater (10%)
    const soilMoisturePct = n(budget.soilMoisturePct);
    const groundwaterPct = n(budget.groundwaterPct);
    const soilMoistureWater = (soilMoisturePct / 100) * totalRainfallWater;
    const groundwaterWater = (groundwaterPct / 100) * totalRainfallWater;
    const totalNaturalPct = soilMoisturePct + groundwaterPct;
    const totalNaturalWater = soilMoistureWater + groundwaterWater;

    // 3.1 Structures: Col7 = Col5*Col6, Col9 = 100-Col8, Col10 = Col7*Col9/100
    const structureRows = budget.structures.map((s) => {
      const effectiveStorage = n(s.actualStorageCrL) * n(s.fillingsCount);
      const remainingPct = Math.max(0, 100 - n(s.evaporationPct));
      const netAvailable = (effectiveStorage * remainingPct) / 100;
      return { effectiveStorage, remainingPct, netAvailable };
    });
    const structuresEffectiveTotal = structureRows.reduce((a, b) => a + b.effectiveStorage, 0);
    const structuresWater = structureRows.reduce((a, b) => a + b.netAvailable, 0);

    // 3.2 External Imports: Col7 = (3 * 4 * 5 * 6) / 10,000,000
    const importRows = budget.imports.map((imp) => {
      const importedCrL =
        (n(imp.pumpCount) * n(imp.dischargeLph) * n(imp.daysPerYear) * n(imp.hoursPerDay)) /
        10_000_000;
      return { importedCrL };
    });
    const importedWater = importRows.reduce((a, b) => a + b.importedCrL, 0);

    // 3.3 Total Available Water = 2.3 + 3.1 + 3.2
    const totalAvailableWater = totalNaturalWater + structuresWater + importedWater;

    // 4. Drinking Water Need: Col6 = (2 * 3 * 4) / 10,000,000
    const drinkingRows = budget.drinking.map((d) => {
      const needCrL = (n(d.count) * n(d.dailyNeedLiters) * n(d.days)) / 10_000_000;
      return { needCrL };
    });
    const drinkingWaterNeed = drinkingRows.reduce((a, b) => a + b.needCrL, 0);

    // 4.1 Non-agri ET Loss: Col5 = (3 * 4) / 1000
    const etRows = budget.nonAgriEt.map((et) => {
      const lossCrL = (n(et.areaHa) * n(et.etMm)) / 1000;
      return { lossCrL };
    });
    const nonAgriTotalArea = budget.nonAgriEt.reduce((a, b) => a + n(b.areaHa), 0);
    const nonAgriEtLoss = etRows.reduce((a, b) => a + b.lossCrL, 0);

    // 4.2 Water Left for Crops = 3.3 - 4 - 4.1
    const waterLeftForCrops = totalAvailableWater - drinkingWaterNeed - nonAgriEtLoss;

    // 5. Kharif Crops (5.1 + 5.2 + 5.3 + 5.4)
    const kharifMajorTotal = sumCropSection(budget.kharifMajor);
    const kharifVegTotal = sumCropSection(budget.kharifVegetables);
    const kharifBiTotal = sumCropSection(budget.kharifBiSeasonal);
    const kharifPerennialTotal = sumCropSection(budget.kharifPerennial);
    const kharifTotalWater =
      kharifMajorTotal + kharifVegTotal + kharifBiTotal + kharifPerennialTotal;

    // 5.6 Kharif Water Use Index = 5.5 / 4.2
    const kharifWaterIndex =
      waterLeftForCrops > 0
        ? kharifTotalWater / waterLeftForCrops
        : kharifTotalWater > 0
          ? 99.99
          : 0;

    // 5.7 Remaining Water After Kharif = 4.2 - 5.5
    const remainingAfterKharif = waterLeftForCrops - kharifTotalWater;

    // 6. Rabi & Summer Crops (6.1 + 6.2 + 6.3)
    const rabiMajorTotal = sumCropSection(budget.rabiMajor);
    const rabiVegTotal = sumCropSection(budget.rabiVegetables);
    const summerTotal = sumCropSection(budget.summerCrops);
    const rabiSummerTotalWater = rabiMajorTotal + rabiVegTotal + summerTotal;

    // 6.5 Final Water Balance = 5.7 - 6.4
    const finalWaterBalance = remainingAfterKharif - rabiSummerTotalWater;
    const waterDeficit = finalWaterBalance < 0 ? Math.abs(finalWaterBalance) : 0;
    const waterSurplus = finalWaterBalance > 0 ? finalWaterBalance : 0;

    // 6.6 Rabi Water Use Index = 6.4 / 5.7
    const rabiWaterIndex =
      remainingAfterKharif > 0
        ? rabiSummerTotalWater / remainingAfterKharif
        : rabiSummerTotalWater > 0
          ? 99.99
          : 0;

    const status: 'Safe' | 'Unsafe' = rabiWaterIndex < 1 && finalWaterBalance >= 0 ? 'Safe' : 'Unsafe';

    return {
      totalRainfallWater,
      soilMoistureWater,
      groundwaterWater,
      totalNaturalPct,
      totalNaturalWater,
      structureRows,
      structuresEffectiveTotal,
      structuresWater,
      importRows,
      importedWater,
      totalAvailableWater,
      drinkingRows,
      drinkingWaterNeed,
      etRows,
      nonAgriTotalArea,
      nonAgriEtLoss,
      waterLeftForCrops,
      kharifMajorTotal,
      kharifVegTotal,
      kharifBiTotal,
      kharifPerennialTotal,
      kharifTotalWater,
      kharifWaterIndex,
      remainingAfterKharif,
      rabiMajorTotal,
      rabiVegTotal,
      summerTotal,
      rabiSummerTotalWater,
      finalWaterBalance,
      waterDeficit,
      waterSurplus,
      rabiWaterIndex,
      status,
    };
  }, [villageAreaHa, rainfallMm, budget]);

  // Row Updaters (pre-provided standard constants are strictly blocked from editing for all user roles)
  const updateStructure = (idx: number, field: keyof WaterStructureRow, value: string) => {
    if (field === 'name' || field === 'evaporationPct' || field === 'rateHint') return;
    setBudget((prev) => {
      const next = [...prev.structures];
      const updated = { ...next[idx], [field]: value };
      // Helpful formula assist for rows 1-4 with per-ha standard capacity (e.g. 0.024 Cr L/ha)
      if (field === 'countOrHa' && updated.rateHint && value.trim() !== '') {
        const autoCap = (n(value) * updated.rateHint).toFixed(3);
        updated.totalCapacityCrL = autoCap;
        if (!next[idx].actualStorageCrL) {
          updated.actualStorageCrL = autoCap;
        }
      }
      next[idx] = updated;
      return { ...prev, structures: next };
    });
  };

  const updateImport = (idx: number, field: keyof WaterImportRow, value: string) => {
    if (field === 'source') return;
    setBudget((prev) => {
      const next = [...prev.imports];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, imports: next };
    });
  };

  const updateDrinking = (idx: number, field: keyof DrinkingWaterRow, value: string) => {
    if (field === 'usage' || field === 'dailyNeedLiters' || field === 'days') return;
    setBudget((prev) => {
      const next = [...prev.drinking];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, drinking: next };
    });
  };

  const updateNonAgri = (idx: number, field: keyof NonAgriEtRow, value: string) => {
    if (field === 'landType' || field === 'etMm') return;
    setBudget((prev) => {
      const next = [...prev.nonAgriEt];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, nonAgriEt: next };
    });
  };

  type CropSectionKey =
    | 'kharifMajor'
    | 'kharifVegetables'
    | 'kharifBiSeasonal'
    | 'kharifPerennial'
    | 'rabiMajor'
    | 'rabiVegetables'
    | 'summerCrops';

  const updateCropRow = (
    section: CropSectionKey,
    idx: number,
    field: keyof CropWaterRow,
    value: string
  ) => {
    setBudget((prev) => {
      const target = prev[section][idx];
      const isFixedRow = target && !target.id.startsWith('custom_');
      if (
        isFixedRow &&
        (field === 'cropName' || field === 'rainfedReqPerHa' || field === 'floodReqPerHa')
      ) {
        return prev;
      }
      const next = [...prev[section]];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, [section]: next };
    });
  };

  const addCropRow = (section: CropSectionKey) => {
    setBudget((prev) => ({
      ...prev,
      [section]: [
        ...prev[section],
        makeCropRow(`custom_${Date.now()}`, 'नई फसल', '0.50'),
      ],
    }));
  };

  const removeCropRow = (section: CropSectionKey, idx: number) => {
    setBudget((prev) => {
      const target = prev[section][idx];
      if (target && !target.id.startsWith('custom_')) {
        return prev;
      }
      return {
        ...prev,
        [section]: prev[section].filter((_, i) => i !== idx),
      };
    });
  };

  const resetForm = () => {
    setProjectGeo(EMPTY_PROJECT_GEO);
    setVillage('');
    setBudgetYear('');
    setBudgetMonth('');
    setEntryDate('');
    setVillageAreaHa('');
    setRainfallMm('');
    setBudget(createBlankBudgetData());
    setIsEditing(false);
    setEditId(null);
    setFormError(null);
  };

  const handleEdit = (rec: Form9WaterBudgetRecord) => {
    setIsEditing(true);
    setEditId(rec.id);
    onShowEntryForm?.();
    const resolvedGeo = resolveGeoSelection({
      organizationId: rec.organizationId || '',
      organizationName: rec.organizationName || '',
      projectId: rec.projectId || '',
      projectName: rec.projectName || '',
      stateName: rec.stateName || '',
      districtName: rec.districtName || '',
      tehsilName: rec.tehsilName || '',
      blockName: rec.blockName || '',
      clusterName: rec.clusterName || '',
      villageName: rec.village || '',
    });
    setProjectGeo(resolvedGeo);
    setVillage((resolvedGeo.villageName || rec.village) as VillageType);
    const matchedMonth =
      rec.month ||
      MONTH_OPTIONS.find((m) => (rec.monthYear || '').toLowerCase().includes(m.toLowerCase().slice(0, 3))) ||
      '';
    const yearMatch = (rec.monthYear || '').match(/\d{4}(?:-\d{2})?/);
    setBudgetMonth(matchedMonth);
    setBudgetYear(yearMatch ? yearMatch[0] : '');
    setEntryDate(rec.entryDate || '');
    setVillageAreaHa(rec.villageAreaHa ? String(rec.villageAreaHa) : '');
    setRainfallMm(rec.rainfallMm ? String(rec.rainfallMm) : '');
    if (rec.budgetData && typeof rec.budgetData === 'object') {
      setBudget(enforceFixedTemplateValues(rec.budgetData));
    } else {
      setBudget(createBlankBudgetData());
    }
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      handleEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!village.trim()) {
      setFormError('कृपया गाँव का नाम (Village) चुनें।');
      return;
    }
    if (!budgetYear.trim() || !budgetMonth.trim() || !villageAreaHa.trim() || !rainfallMm.trim()) {
      setFormError(
        'कृपया महीना और साल (Month & Year), गाँव का क्षेत्रफल (हेक्टेयर), और वर्षा (मिमी) दर्ज करें।'
      );
      return;
    }
    setFormError(null);

    const lockedBudget = enforceFixedTemplateValues(budget);

    const record: Form9WaterBudgetRecord = {
      id: isEditing && editId ? editId : generateId(),
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || undefined,
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || undefined,
      clusterName: projectGeo.clusterName || undefined,
      month: budgetMonth,
      entryDate: entryDate || undefined,
      village,
      monthYear: monthYear.trim(),
      villageAreaHa: n(villageAreaHa),
      rainfallMm: n(rainfallMm),
      totalRainfallWater: Number(calc.totalRainfallWater.toFixed(2)),
      totalNaturalWater: Number(calc.totalNaturalWater.toFixed(2)),
      structuresWater: Number(calc.structuresWater.toFixed(2)),
      importedWater: Number(calc.importedWater.toFixed(2)),
      totalAvailableWater: Number(calc.totalAvailableWater.toFixed(2)),
      drinkingWaterNeed: Number(calc.drinkingWaterNeed.toFixed(2)),
      nonAgriEtLoss: Number(calc.nonAgriEtLoss.toFixed(2)),
      waterLeftForCrops: Number(calc.waterLeftForCrops.toFixed(2)),
      kharifTotalWater: Number(calc.kharifTotalWater.toFixed(2)),
      kharifWaterIndex: Number(calc.kharifWaterIndex.toFixed(2)),
      remainingAfterKharif: Number(calc.remainingAfterKharif.toFixed(2)),
      rabiSummerTotalWater: Number(calc.rabiSummerTotalWater.toFixed(2)),
      finalWaterBalance: Number(calc.finalWaterBalance.toFixed(2)),
      rabiWaterIndex: Number(calc.rabiWaterIndex.toFixed(2)),
      status: calc.status,
      budgetData: lockedBudget,
      createdAt:
        isEditing && editId
          ? waterBudgets.find((x) => x.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(record);
    } else {
      onAdd(record);
    }
    resetForm();
  };

  const handleExport = () => {
    const rows = waterBudgets.map((w, idx) => ({
      'S.N.': idx + 1,
      'Village (गाँव)': w.village,
      'Month & Year (महिना और साल)': w.monthYear,
      'Village Area (ha)': w.villageAreaHa,
      'Rainfall (mm)': w.rainfallMm,
      '1. Total Rainfall Water (Cr L)': w.totalRainfallWater,
      '2.3 Natural Moisture + GW (Cr L)': w.totalNaturalWater,
      '3.1 Structures Storage (Cr L)': w.structuresWater,
      '3.2 External Import (Cr L)': w.importedWater,
      '3.3 Total Available Water (Cr L)': w.totalAvailableWater,
      '4. Drinking Water Need (Cr L)': w.drinkingWaterNeed,
      '4.1 Non-Agri ET Loss (Cr L)': w.nonAgriEtLoss,
      '4.2 Water Left for Crops (Cr L)': w.waterLeftForCrops,
      '5.5 Kharif Demand (Cr L)': w.kharifTotalWater,
      '5.6 Kharif Water Use Index': w.kharifWaterIndex,
      '5.7 Remaining After Kharif (Cr L)': w.remainingAfterKharif,
      '6.4 Rabi + Summer Demand (Cr L)': w.rabiSummerTotalWater,
      '6.5 Final Balance Deficit/Surplus (Cr L)': w.finalWaterBalance,
      '6.6 Rabi Water Use Index': w.rabiWaterIndex,
      'Status (निष्कर्ष)': w.status === 'Safe' ? 'सुरक्षित स्थिति (Safe)' : 'असुरक्षित स्थिति (Unsafe)',
    }));
    onExportCSV(rows, 'Form9_Village_Water_Budget');
  };

  const show = (tab: TabId) => activeTab === 'all' || activeTab === tab;
  const cellInput =
    'w-full min-w-[72px] px-2 py-1 border border-slate-200 rounded text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white text-right font-mono';

  const renderCropTable = (
    title: string,
    sectionKey: CropSectionKey,
    rows: CropWaterRow[],
    sectionTotal: number
  ) => (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <h5 className="text-xs font-bold text-slate-800">{title}</h5>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-sky-700 font-mono">
            कुल: {fmt(sectionTotal)} करोड़ ली.
          </span>
          <button
            type="button"
            onClick={() => addCropRow(sectionKey)}
            className="px-2.5 py-1 bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 rounded text-[11px] font-semibold flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            फसल जोड़ें
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600">
              <th className="py-2 px-2.5 font-bold min-w-[130px]">फसल का नाम</th>
              <th className="py-2 px-2 font-bold text-right">
                कुल क्षेत्र (हे)
                <div className="text-[9px] font-mono text-slate-400">1 = 2+5+8</div>
              </th>
              <th className="py-2 px-2 font-bold text-right">
                वर्षा सिंचित (हे)
                <div className="text-[9px] font-mono text-slate-400">2</div>
              </th>
              <th className="py-2 px-2 font-bold text-right">
                प्रति हे. पानी
                <div className="text-[9px] font-mono text-slate-400">3</div>
              </th>
              <th className="py-2 px-2 font-bold text-right bg-sky-50/50">
                आवश्यक जल
                <div className="text-[9px] font-mono text-sky-600">4 = 2×3</div>
              </th>
              <th className="py-2 px-2 font-bold text-right">
                बाढ़ सिंचाई (हे)
                <div className="text-[9px] font-mono text-slate-400">5</div>
              </th>
              <th className="py-2 px-2 font-bold text-right">
                प्रति हे. पानी
                <div className="text-[9px] font-mono text-slate-400">6</div>
              </th>
              <th className="py-2 px-2 font-bold text-right bg-sky-50/50">
                आवश्यक पानी
                <div className="text-[9px] font-mono text-sky-600">7 = 5×6</div>
              </th>
              <th className="py-2 px-2 font-bold text-right">
                सूक्ष्म सिंचाई (हे)
                <div className="text-[9px] font-mono text-slate-400">8</div>
              </th>
              <th className="py-2 px-2 font-bold text-right bg-slate-100/60">
                सूक्ष्म/हे. (60%)
                <div className="text-[9px] font-mono text-slate-500">9 = 6×0.60</div>
              </th>
              <th className="py-2 px-2 font-bold text-right bg-sky-50/50">
                आवश्यक पानी
                <div className="text-[9px] font-mono text-sky-600">10 = 8×9</div>
              </th>
              <th className="py-2 px-2.5 font-bold text-right bg-emerald-50/70 text-emerald-800">
                कुल पानी (करोड़ ली.)
                <div className="text-[9px] font-mono text-emerald-600">11 = 4+7+10</div>
              </th>
              <th className="py-2 px-1.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, idx) => {
              const c = calcCropRow(row);
              const isFixedRow = !row.id.startsWith('custom_');
              return (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="py-1.5 px-2.5">
                    {isFixedRow ? (
                      <div
                        className="flex items-center gap-1.5 px-1.5 py-1 text-xs font-semibold text-slate-800"
                        title="Fixed standard crop — cannot be modified by any user"
                      >
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{row.cropName}</span>
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={row.cropName}
                        onChange={(e) => updateCropRow(sectionKey, idx, 'cropName', e.target.value)}
                        className="w-full px-2 py-1 border border-slate-200 focus:border-sky-400 rounded text-xs font-medium text-slate-800 bg-white focus:outline-none"
                      />
                    )}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono font-semibold text-slate-700">
                    {fmt(c.totalArea)}
                  </td>
                  <td className="py-1.5 px-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0"
                      value={row.rainfedAreaHa}
                      onChange={(e) =>
                        updateCropRow(sectionKey, idx, 'rainfedAreaHa', e.target.value)
                      }
                      className={cellInput}
                    />
                  </td>
                  <td className="py-1.5 px-1.5 text-right">
                    {isFixedRow ? (
                      <span
                        className="inline-flex items-center justify-end gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none"
                        title="Fixed standard water rate — locked for all users"
                      >
                        <Lock className="w-2.5 h-2.5 text-slate-400" />
                        {row.rainfedReqPerHa}
                      </span>
                    ) : (
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.rainfedReqPerHa}
                        onChange={(e) =>
                          updateCropRow(sectionKey, idx, 'rainfedReqPerHa', e.target.value)
                        }
                        className="w-16 px-1.5 py-1 border border-slate-200 rounded text-xs text-right font-mono bg-white text-slate-700"
                      />
                    )}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-sky-800 bg-sky-50/30">
                    {fmt(c.rainfedWater)}
                  </td>
                  <td className="py-1.5 px-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0"
                      value={row.floodAreaHa}
                      onChange={(e) =>
                        updateCropRow(sectionKey, idx, 'floodAreaHa', e.target.value)
                      }
                      className={cellInput}
                    />
                  </td>
                  <td className="py-1.5 px-1.5 text-right">
                    {isFixedRow ? (
                      <span
                        className="inline-flex items-center justify-end gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none"
                        title="Fixed standard water rate — locked for all users"
                      >
                        <Lock className="w-2.5 h-2.5 text-slate-400" />
                        {row.floodReqPerHa}
                      </span>
                    ) : (
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.floodReqPerHa}
                        onChange={(e) =>
                          updateCropRow(sectionKey, idx, 'floodReqPerHa', e.target.value)
                        }
                        className="w-16 px-1.5 py-1 border border-slate-200 rounded text-xs text-right font-mono bg-white text-slate-700"
                      />
                    )}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-sky-800 bg-sky-50/30">
                    {fmt(c.floodWater)}
                  </td>
                  <td className="py-1.5 px-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0"
                      value={row.microAreaHa}
                      onChange={(e) =>
                        updateCropRow(sectionKey, idx, 'microAreaHa', e.target.value)
                      }
                      className={cellInput}
                    />
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-slate-500 bg-slate-50">
                    {fmt(c.microReq)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-sky-800 bg-sky-50/30">
                    {fmt(c.microWater)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/40">
                    {fmt(c.totalWater)}
                  </td>
                  <td className="py-1.5 px-1.5 text-right">
                    {!isFixedRow && rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeCropRow(sectionKey, idx)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                        title="Remove custom crop row"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-slate-50 font-bold text-slate-800 border-t border-slate-200">
              <td colSpan={11} className="py-2 px-3 text-right">
                कुल आवश्यक पानी (करोड़ लीटर)
              </td>
              <td className="py-2 px-2.5 text-right font-mono text-emerald-800 bg-emerald-50">
                {fmt(sectionTotal)}
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Live Formula KPI Strip & Main Form Container */}
      {!hideEntryForm && (
      <>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">1. कुल वर्षा जल</div>
          <div className="text-lg font-bold font-mono text-sky-700 mt-1">
            {fmt(calc.totalRainfallWater)}
          </div>
          <div className="text-[10px] text-slate-400">करोड़ लीटर</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">3.3 कुल उपलब्ध पानी</div>
          <div className="text-lg font-bold font-mono text-blue-700 mt-1">
            {fmt(calc.totalAvailableWater)}
          </div>
          <div className="text-[10px] text-slate-400">2.3 + 3.1 + 3.2</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">4.2 फसल हेतु बचा पानी</div>
          <div className="text-lg font-bold font-mono text-teal-700 mt-1">
            {fmt(calc.waterLeftForCrops)}
          </div>
          <div className="text-[10px] text-slate-400">3.3 - 4 - 4.1</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">5.5 खरीफ मांग / सूचकांक</div>
          <div className="text-lg font-bold font-mono text-indigo-700 mt-1">
            {fmt(calc.kharifTotalWater)}{' '}
            <span className="text-xs text-slate-500">({fmt(calc.kharifWaterIndex)})</span>
          </div>
          <div className="text-[10px] text-slate-400">शेष 5.7: {fmt(calc.remainingAfterKharif)}</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">6.4 रबी+गर्मी मांग</div>
          <div className="text-lg font-bold font-mono text-amber-700 mt-1">
            {fmt(calc.rabiSummerTotalWater)}
          </div>
          <div className="text-[10px] text-slate-400">
            शेष 6.5: {fmt(calc.finalWaterBalance)}
          </div>
        </div>

        <div
          className={`rounded-xl border p-3.5 shadow-xs ${
            calc.status === 'Safe'
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-rose-50 border-rose-200'
          }`}
        >
          <div className="text-[10px] font-bold uppercase text-slate-600">6.6 रबी सूचकांक / स्थिति</div>
          <div
            className={`text-lg font-bold font-mono mt-1 ${
              calc.status === 'Safe' ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {calc.rabiWaterIndex >= 99.99 ? '>99' : fmt(calc.rabiWaterIndex)}
          </div>
          <div
            className={`text-[10px] font-bold ${
              calc.status === 'Safe' ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {calc.status === 'Safe' ? 'सुरक्षित स्थिति (Safe)' : 'असुरक्षित स्थिति (Unsafe)'}
          </div>
        </div>
      </div>

      {/* Main Form Container */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
      >
        {/* Header Bar */}
        <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-sky-50 to-white flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing
                  ? 'Edit Water Budget (पानी का बजट संशोधित करें)'
                  : 'Form 9: पानी का बजट (Village Water Budget Calculator)'}
              </h3>
              <p className="text-xs text-slate-500">
                केवल मानक फॉर्मूले के साथ खाली फॉर्म — गाँव के आंकड़े भरें और सभी जल उपलब्धता, फसल मांग व सूचकांक अपने आप कैलकुलेट होंगे।
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <DropdownManagerButton
              formTitle="Form 9: Water Budget"
              fields={[{ fieldKey: 'village_name', label: 'Villages' }]}
            />
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Form
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              {isEditing ? 'Update Water Budget' : 'Save Water Budget'}
            </button>
          </div>
        </div>

        {/* Locked Standard Constants Notice */}
        <div className="px-5 py-2.5 bg-amber-50/80 border-b border-amber-200/80 flex items-center gap-2 text-[11px] font-semibold text-amber-900">
          <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>
            Pre-provided standard constants (Soil Moisture %, Groundwater %, Structure Evaporation %, Drinking daily norms, ET mm & Crop water rates) are fixed and locked for all user roles.
          </span>
        </div>

        {/* Project / Geo & Village / Period Header Inputs */}
        <div className="p-5 bg-slate-50/60 border-b border-slate-200 space-y-4">
          <ProjectGeoLinkSelector
            value={projectGeo}
            onChange={(next) => {
              setProjectGeo(next);
              if (next.villageName !== projectGeo.villageName || next.villageName) {
                setVillage(next.villageName as VillageType);
              }
            }}
            showVillage
          />

          <DatePeriodPicker
            year={budgetYear}
            onChangeYear={setBudgetYear}
            month={budgetMonth}
            onChangeMonth={setBudgetMonth}
            date={entryDate}
            onChangeDate={setEntryDate}
            dateLabel="Survey / Entry Date"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <ManagedDropdown
              fieldKey="village_name"
              label="गाँव का नाम (Village)"
              value={village}
              onChange={(v) => {
                setVillage(v as VillageType);
                setProjectGeo((prev) =>
                  resolveGeoSelection({
                    organizationId: prev.organizationId,
                    organizationName: prev.organizationName,
                    projectId: prev.projectId,
                    projectName: prev.projectName,
                    villageName: v,
                  })
                );
              }}
              defaultOptions={allVillages}
              required
            />

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                1. गाँव का क्षेत्रफल (हेक्टेयर) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={villageAreaHa}
                onChange={(e) => setVillageAreaHa(e.target.value)}
                placeholder="Enter village area (ha)"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                1. वर्षा (मिलीमीटर / mm) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={rainfallMm}
                onChange={(e) => setRainfallMm(e.target.value)}
                placeholder="Enter rainfall (mm)"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>
        </div>

        {/* Section Filter Bar */}
        <div className="px-5 py-3 bg-white border-b border-slate-200 flex flex-wrap gap-1.5">
          {SECTION_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                activeTab === t.id
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {formError && (
          <div className="mx-5 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
            <button type="button" onClick={() => setFormError(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="p-5 space-y-6">
          {/* ================= SECTIONS 1, 2, 3 (WATER SUPPLY) ================= */}
          {show('supply') && (
            <div className="space-y-6">
              {/* Section 1 & 2 */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* 1. Rainfall Water Box */}
                <div className="lg:col-span-5 bg-sky-50/60 rounded-xl border border-sky-200 p-4 space-y-3">
                  <h4 className="text-xs font-bold text-sky-900">
                    1. गाँव में उपलब्ध कुल वर्षा जल
                  </h4>
                  <div className="text-[11px] text-slate-600 font-mono bg-white p-2.5 rounded-lg border border-sky-100">
                    Formula: 4 = (क्षेत्रफल × वर्षा) / 1000
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <div className="text-[10px] text-slate-500">क्षेत्रफल (हे)</div>
                      <div className="text-sm font-bold font-mono text-slate-800">
                        {villageAreaHa || '0'}
                      </div>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <div className="text-[10px] text-slate-500">वर्षा (मिमी)</div>
                      <div className="text-sm font-bold font-mono text-slate-800">
                        {rainfallMm || '0'}
                      </div>
                    </div>
                    <div className="bg-sky-600 text-white p-2.5 rounded-lg">
                      <div className="text-[10px] text-sky-100">कुल वर्षा जल</div>
                      <div className="text-sm font-bold font-mono">
                        {fmt(calc.totalRainfallWater)} Cr L
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Soil Moisture & Groundwater Recharge */}
                <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                    <h4 className="text-xs font-bold text-slate-800">
                      2. गाँव में मिट्टी की नमी और भूजल पुनर्भरण से प्राप्त कुल पानी
                    </h4>
                  </div>
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/60 border-b border-slate-200 text-slate-600 text-[11px]">
                        <th className="py-2 px-3">अ क्र</th>
                        <th className="py-2 px-3">विभाजन का प्रकार</th>
                        <th className="py-2 px-3 text-right">प्रतिशत (%)</th>
                        <th className="py-2 px-3 text-right">कुल वर्षा जल (Cr L)</th>
                        <th className="py-2 px-3 text-right bg-sky-50/70">उपलब्ध पानी (Cr L)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-2 px-3 font-mono text-slate-500">2.1</td>
                        <td className="py-2 px-3 font-medium">मिट्टी की नमी (Soil Moisture)</td>
                        <td className="py-2 px-3 text-right">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-slate-700 select-none"
                            title="Fixed constant — locked for all users"
                          >
                            <Lock className="w-3 h-3 text-slate-400" />
                            {budget.soilMoisturePct}%
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                          {fmt(calc.totalRainfallWater)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-sky-800 bg-sky-50/40">
                          {fmt(calc.soilMoistureWater)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-mono text-slate-500">2.2</td>
                        <td className="py-2 px-3 font-medium">प्राकृतिक भूजल भण्डार (Groundwater)</td>
                        <td className="py-2 px-3 text-right">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-slate-700 select-none"
                            title="Fixed constant — locked for all users"
                          >
                            <Lock className="w-3 h-3 text-slate-400" />
                            {budget.groundwaterPct}%
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                          {fmt(calc.totalRainfallWater)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-sky-800 bg-sky-50/40">
                          {fmt(calc.groundwaterWater)}
                        </td>
                      </tr>
                      <tr className="bg-slate-50 font-bold">
                        <td className="py-2 px-3 font-mono">2.3</td>
                        <td className="py-2 px-3">कुल (Total Natural Water)</td>
                        <td className="py-2 px-3 text-right font-mono">{fmt(calc.totalNaturalPct, 0)}%</td>
                        <td className="py-2 px-3" />
                        <td className="py-2 px-3 text-right font-mono text-sky-900 bg-sky-100/70">
                          {fmt(calc.totalNaturalWater)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3.1 Soil & Water Conservation Structures */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800">
                    3.1 मिट्टी और जल के संरचनाओं में रुकने वाला पानी (करोड़ लीटर)
                  </h4>
                  <span className="text-xs font-bold font-mono text-sky-700">
                    कुल: {fmt(calc.structuresWater)} करोड़ ली.
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-2.5">अ क्र</th>
                        <th className="py-2 px-2.5 min-w-[200px]">उपचार / संरचना</th>
                        <th className="py-2 px-2 text-right">
                          संख्या / हे.
                          <div className="text-[9px] font-mono text-slate-400">3</div>
                        </th>
                        <th className="py-2 px-2 text-right">
                          कुल भंडारण क्षमता
                          <div className="text-[9px] font-mono text-slate-400">4</div>
                        </th>
                        <th className="py-2 px-2 text-right">
                          वास्तविक जल भंडारण
                          <div className="text-[9px] font-mono text-slate-400">5</div>
                        </th>
                        <th className="py-2 px-2 text-right">
                          भरने की संख्या
                          <div className="text-[9px] font-mono text-slate-400">6</div>
                        </th>
                        <th className="py-2 px-2 text-right bg-sky-50/50">
                          प्रभावी क्षमता
                          <div className="text-[9px] font-mono text-sky-600">7 = 5×6</div>
                        </th>
                        <th className="py-2 px-2 text-right">
                          वाष्पीकरण (%)
                          <div className="text-[9px] font-mono text-slate-400">8</div>
                        </th>
                        <th className="py-2 px-2 text-right bg-slate-100/60">
                          शेष पानी (%)
                          <div className="text-[9px] font-mono text-slate-500">9 = 100-8</div>
                        </th>
                        <th className="py-2 px-2.5 text-right bg-emerald-50/70 text-emerald-800">
                          कुल उपलब्ध जल
                          <div className="text-[9px] font-mono text-emerald-600">10 = 7×9/100</div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {budget.structures.map((s, idx) => {
                        const res = calc.structureRows[idx];
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/70">
                            <td className="py-1.5 px-2.5 font-mono text-slate-400">{idx + 1}</td>
                            <td className="py-1.5 px-2.5 font-medium text-slate-800">{s.name}</td>
                            <td className="py-1.5 px-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                placeholder="0"
                                value={s.countOrHa}
                                onChange={(e) => updateStructure(idx, 'countOrHa', e.target.value)}
                                className={cellInput}
                              />
                            </td>
                            <td className="py-1.5 px-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                placeholder="0.00"
                                value={s.totalCapacityCrL}
                                onChange={(e) =>
                                  updateStructure(idx, 'totalCapacityCrL', e.target.value)
                                }
                                className={cellInput}
                              />
                            </td>
                            <td className="py-1.5 px-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                placeholder="0.00"
                                value={s.actualStorageCrL}
                                onChange={(e) =>
                                  updateStructure(idx, 'actualStorageCrL', e.target.value)
                                }
                                className={cellInput}
                              />
                            </td>
                            <td className="py-1.5 px-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                placeholder="0"
                                value={s.fillingsCount}
                                onChange={(e) =>
                                  updateStructure(idx, 'fillingsCount', e.target.value)
                                }
                                className={cellInput}
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono text-sky-800 bg-sky-50/30">
                              {fmt(res.effectiveStorage)}
                            </td>
                            <td className="py-1.5 px-1.5 text-right">
                              <span
                                className="inline-flex items-center justify-end gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none"
                                title="Fixed evaporation % — locked for all users"
                              >
                                <Lock className="w-2.5 h-2.5 text-slate-400" />
                                {s.evaporationPct}%
                              </span>
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono text-slate-600 bg-slate-50">
                              {fmt(res.remainingPct, 0)}%
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/40">
                              {fmt(res.netAvailable)}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-50 font-bold border-t border-slate-200">
                        <td colSpan={6} className="py-2 px-3 text-right">
                          कुल (3.1 Total)
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-sky-900">
                          {fmt(calc.structuresEffectiveTotal)}
                        </td>
                        <td colSpan={2} />
                        <td className="py-2 px-2.5 text-right font-mono text-emerald-900 bg-emerald-100/70">
                          {fmt(calc.structuresWater)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3.2 External Imported Water */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800">
                    3.2 गाँव के बाहर से गाँव में आयात होने वाला पानी (नहर, बांध, झील, नदियाँ, आदि)
                  </h4>
                  <span className="text-xs font-bold font-mono text-sky-700">
                    कुल: {fmt(calc.importedWater)} करोड़ ली.
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3">अ क्र</th>
                        <th className="py-2 px-3">पानी का स्रोत</th>
                        <th className="py-2 px-2 text-right">पंप की कुल संख्या (3)</th>
                        <th className="py-2 px-2 text-right">प्रति घंटे डिस्चार्ज (लीटर) (4)</th>
                        <th className="py-2 px-2 text-right">साल में कुल दिन (5)</th>
                        <th className="py-2 px-2 text-right">प्रतिदिन औसत घंटे (6)</th>
                        <th className="py-2 px-3 text-right bg-emerald-50/70 text-emerald-800">
                          कुल आयात (करोड़ ली.)
                          <div className="text-[9px] font-mono text-emerald-600">
                            7 = (3×4×5×6) / 1,00,00,000
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {budget.imports.map((imp, idx) => (
                        <tr key={imp.id} className="hover:bg-slate-50/70">
                          <td className="py-1.5 px-3 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-1.5 px-3 font-medium text-slate-800">{imp.source}</td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="0"
                              value={imp.pumpCount}
                              onChange={(e) => updateImport(idx, 'pumpCount', e.target.value)}
                              className={cellInput}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="0"
                              value={imp.dischargeLph}
                              onChange={(e) => updateImport(idx, 'dischargeLph', e.target.value)}
                              className={cellInput}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="0"
                              value={imp.daysPerYear}
                              onChange={(e) => updateImport(idx, 'daysPerYear', e.target.value)}
                              className={cellInput}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="0"
                              value={imp.hoursPerDay}
                              onChange={(e) => updateImport(idx, 'hoursPerDay', e.target.value)}
                              className={cellInput}
                            />
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-bold text-emerald-800 bg-emerald-50/40">
                            {fmt(calc.importRows[idx].importedCrL)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3.3 Total Available Water Stock */}
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold text-blue-900">
                    3.3 गांव में सभी जरूरतों के लिए उपलब्ध पानी (करोड़ लीटर)
                  </h4>
                  <p className="text-[11px] text-blue-800/80 mt-0.5">
                    उपलब्ध पानी का कुल स्टॉक = बिंदु 2.3 ({fmt(calc.totalNaturalWater)}) + बिंदु 3.1 (
                    {fmt(calc.structuresWater)}) + बिंदु 3.2 ({fmt(calc.importedWater)})
                  </p>
                </div>
                <div className="text-xl font-extrabold font-mono text-blue-900 bg-white px-4 py-2 rounded-lg border border-blue-200 shrink-0">
                  {fmt(calc.totalAvailableWater)} Cr L
                </div>
              </div>
            </div>
          )}

          {/* ================= SECTION 4 (DRINKING & NON-AGRI ET) ================= */}
          {show('noncrop') && (
            <div className="space-y-6">
              {/* 4. Drinking Water Requirement */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800">
                    4. पीने के पानी की कुल आवश्यकता (करोड़ लीटर)
                  </h4>
                  <span className="text-xs font-bold font-mono text-amber-700">
                    कुल: {fmt(calc.drinkingWaterNeed)} करोड़ ली.
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3">अ क्र</th>
                        <th className="py-2 px-3 min-w-[220px]">प्रयोग</th>
                        <th className="py-2 px-2 text-right">कुल संख्या (2)</th>
                        <th className="py-2 px-2 text-right">प्रतिदिन लागत (लीटर) (3)</th>
                        <th className="py-2 px-2 text-right">दिन (4)</th>
                        <th className="py-2 px-3 text-right bg-amber-50/70 text-amber-900">
                          आवश्यक पानी (करोड़ ली.)
                          <div className="text-[9px] font-mono text-amber-700">
                            6 = (2×3×4) / 1,00,00,000
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {budget.drinking.map((d, idx) => (
                        <tr key={d.id} className="hover:bg-slate-50/70">
                          <td className="py-1.5 px-3 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-1.5 px-3 font-medium text-slate-800">{d.usage}</td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="0"
                              value={d.count}
                              onChange={(e) => updateDrinking(idx, 'count', e.target.value)}
                              className={cellInput}
                            />
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <span
                              className="inline-flex items-center justify-end gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none"
                              title="Fixed standard daily requirement — locked for all users"
                            >
                              <Lock className="w-2.5 h-2.5 text-slate-400" />
                              {d.dailyNeedLiters}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <span
                              className="inline-flex items-center justify-end gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none"
                              title="Fixed standard days — locked for all users"
                            >
                              <Lock className="w-2.5 h-2.5 text-slate-400" />
                              {d.days}
                            </span>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-bold text-amber-900 bg-amber-50/40">
                            {fmt(calc.drinkingRows[idx].needCrL)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-bold border-t border-slate-200">
                        <td colSpan={5} className="py-2 px-3 text-right">
                          साल भर पीने के लिए कुल पानी (1 + 2 + 3 + 4 + 5)
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-amber-900 bg-amber-100/70">
                          {fmt(calc.drinkingWaterNeed)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 4.1 Non-Agri ET Loss */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800">
                    4.1 गैर-खेती जमीन, जंगल, बंजर जमीन, चारागाह जमीन से वाष्पोत्सर्जन (Evapotranspiration)
                  </h4>
                  <span className="text-xs font-bold font-mono text-amber-700">
                    कुल: {fmt(calc.nonAgriEtLoss)} करोड़ ली.
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">अ क्र</th>
                      <th className="py-2 px-3">भूमि का प्रकार</th>
                      <th className="py-2 px-2 text-right">क्षेत्र (हेक्टेयर) (3)</th>
                      <th className="py-2 px-2 text-right">पानी का वाष्पीकरण (मिमी) (4)</th>
                      <th className="py-2 px-3 text-right bg-amber-50/70 text-amber-900">
                        कुल वाष्पीकरण (करोड़ ली.)
                        <div className="text-[9px] font-mono text-amber-700">5 = (3 × 4) / 1000</div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {budget.nonAgriEt.map((et, idx) => (
                      <tr key={et.id} className="hover:bg-slate-50/70">
                        <td className="py-1.5 px-3 font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-1.5 px-3 font-medium text-slate-800">{et.landType}</td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0.00"
                            value={et.areaHa}
                            onChange={(e) => updateNonAgri(idx, 'areaHa', e.target.value)}
                            className={cellInput}
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <span
                            className="inline-flex items-center justify-end gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none"
                            title="Fixed ET (mm) constant — locked for all users"
                          >
                            <Lock className="w-2.5 h-2.5 text-slate-400" />
                            {et.etMm}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold text-amber-900 bg-amber-50/40">
                          {fmt(calc.etRows[idx].lossCrL)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-bold border-t border-slate-200">
                      <td colSpan={2} className="py-2 px-3 text-right">
                        कुल
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{fmt(calc.nonAgriTotalArea)} हे.</td>
                      <td />
                      <td className="py-2 px-3 text-right font-mono text-amber-900 bg-amber-100/70">
                        {fmt(calc.nonAgriEtLoss)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 4.2 Water Left for Crops */}
              <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold text-teal-900">
                    4.2 फसल के लिए बचा पानी (करोड़ लीटर में)
                  </h4>
                  <p className="text-[11px] text-teal-800/80 mt-0.5">
                    = बिंदु 3.3 ({fmt(calc.totalAvailableWater)}) − बिंदु 4 (
                    {fmt(calc.drinkingWaterNeed)}) − बिंदु 4.1 ({fmt(calc.nonAgriEtLoss)})
                  </p>
                </div>
                <div className="text-xl font-extrabold font-mono text-teal-900 bg-white px-4 py-2 rounded-lg border border-teal-200 shrink-0">
                  {fmt(calc.waterLeftForCrops)} Cr L
                </div>
              </div>
            </div>
          )}

          {/* ================= SECTION 5 (KHARIF CROPS) ================= */}
          {show('kharif') && (
            <div className="space-y-5">
              <h4 className="text-sm font-bold text-slate-900">
                5. खरीफ फसलों के लिए पानी की आवश्यकता (करोड़ लीटर)
              </h4>

              {renderCropTable(
                '5.1 खरीफ मौसम की प्रमुख फसलें',
                'kharifMajor',
                budget.kharifMajor,
                calc.kharifMajorTotal
              )}
              {renderCropTable(
                '5.2 खरीफ सब्जी फसलें',
                'kharifVegetables',
                budget.kharifVegetables,
                calc.kharifVegTotal
              )}
              {renderCropTable(
                '5.3 खरीफ द्वि-मौसमी फसलें',
                'kharifBiSeasonal',
                budget.kharifBiSeasonal,
                calc.kharifBiTotal
              )}
              {renderCropTable(
                '5.4 वार्षिक / बारहमासी फसलें',
                'kharifPerennial',
                budget.kharifPerennial,
                calc.kharifPerennialTotal
              )}

              {/* 5.5, 5.6, 5.7 Kharif Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-1">
                  <div className="text-xs font-bold text-indigo-900">
                    5.5 खरीफ मौसम में फसलों की कुल पानी आवश्यकता
                  </div>
                  <div className="text-[11px] text-indigo-700">बिंदु 5.1 + 5.2 + 5.3 + 5.4</div>
                  <div className="text-xl font-extrabold font-mono text-indigo-900 pt-1">
                    {fmt(calc.kharifTotalWater)} करोड़ ली.
                  </div>
                </div>

                <div
                  className={`p-4 rounded-xl border space-y-1 ${
                    calc.kharifWaterIndex > 1
                      ? 'bg-rose-50 border-rose-200'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">
                    5.6 खरीफ जल-उपयोग सूचकांक
                  </div>
                  <div className="text-[11px] text-slate-600">बिंदु 5.5 ÷ बिंदु 4.2</div>
                  <div
                    className={`text-xl font-extrabold font-mono pt-1 ${
                      calc.kharifWaterIndex > 1 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {calc.kharifWaterIndex >= 99.99 ? '>99' : fmt(calc.kharifWaterIndex)}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 space-y-1">
                  <div className="text-xs font-bold text-teal-900">
                    5.7 खरीफ के बाद शेष पानी का स्टॉक
                  </div>
                  <div className="text-[11px] text-teal-700">बिंदु 4.2 − बिंदु 5.5</div>
                  <div
                    className={`text-xl font-extrabold font-mono pt-1 ${
                      calc.remainingAfterKharif >= 0 ? 'text-teal-900' : 'text-rose-700'
                    }`}
                  >
                    {fmt(calc.remainingAfterKharif)} करोड़ ली.
                  </div>
                </div>
              </div>

              {calc.kharifWaterIndex > 1 && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    यदि खरीफ जल-उपयोग सूचकांक 1 से अधिक है, तो इसका मतलब है कि खरीफ मौसम की संरक्षित सिंचाई आवश्यकताओं को पूरा करने के लिए पानी का स्टॉक अपर्याप्त है और इसके लिए मिट्टी और जल संरक्षण के उपचार के माध्यम से अतिरिक्त पानी उपलब्ध कराने की आवश्यकता है।
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ================= SECTION 6 (RABI & SUMMER CROPS) ================= */}
          {show('rabi') && (
            <div className="space-y-5">
              <h4 className="text-sm font-bold text-slate-900">
                6. रबी और ग्रीष्मकालीन फसलों के लिए पानी की आवश्यकता (करोड़ लीटर)
              </h4>

              {renderCropTable(
                '6.1 रबी मौसम में कुल फसलें',
                'rabiMajor',
                budget.rabiMajor,
                calc.rabiMajorTotal
              )}
              {renderCropTable(
                '6.2 रबी के मौसम में सब्जियों की फसलें',
                'rabiVegetables',
                budget.rabiVegetables,
                calc.rabiVegTotal
              )}
              {renderCropTable(
                '6.3 ग्रीष्मकालीन फसलें (Summer Crops)',
                'summerCrops',
                budget.summerCrops,
                calc.summerTotal
              )}
            </div>
          )}

          {/* ================= SECTION 6.4 - 6.6 & CONCLUSION ================= */}
          {(show('rabi') || show('summary')) && (
            <div className="space-y-4 pt-2">
              <h4 className="text-sm font-bold text-slate-900">
                6.4 – 6.6 अंतिम जल संतुलन एवं निष्कर्ष (Final Water Balance & Conclusion)
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                  <div className="text-xs font-bold text-amber-900">
                    6.4 रबी व गर्मी के मौसम में कुल पानी आवश्यकता
                  </div>
                  <div className="text-[11px] text-amber-800">बिंदु 6.1 + 6.2 + 6.3</div>
                  <div className="text-xl font-extrabold font-mono text-amber-900 pt-1">
                    {fmt(calc.rabiSummerTotalWater)} करोड़ ली.
                  </div>
                </div>

                <div
                  className={`p-4 rounded-xl border space-y-1 ${
                    calc.finalWaterBalance < 0
                      ? 'bg-rose-50 border-rose-200'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">
                    6.5 पानी की कमी / शेष बचा हुआ पानी
                  </div>
                  <div className="text-[11px] text-slate-600">
                    बिंदु 5.7 ({fmt(calc.remainingAfterKharif)}) − बिंदु 6.4 (
                    {fmt(calc.rabiSummerTotalWater)})
                  </div>
                  <div
                    className={`text-xl font-extrabold font-mono pt-1 ${
                      calc.finalWaterBalance < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {fmt(calc.finalWaterBalance)} करोड़ ली.
                  </div>
                  <div className="text-[11px] font-semibold pt-1">
                    {calc.waterDeficit > 0 ? (
                      <span className="text-rose-700">
                        गांव में {fmt(calc.waterDeficit)} करोड़ लीटर पानी की कमी है।
                      </span>
                    ) : (
                      <span className="text-emerald-700">
                        गांव में {fmt(calc.waterSurplus)} करोड़ लीटर पानी बचेगा।
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className={`p-4 rounded-xl border space-y-1.5 ${
                    calc.status === 'Safe'
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-rose-50 border-rose-300'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">
                    6.6 रबी जल-उपयोग सूचकांक & निष्कर्ष
                  </div>
                  <div className="text-[11px] text-slate-600">बिंदु 6.4 ÷ बिंदु 5.7</div>
                  <div
                    className={`text-2xl font-extrabold font-mono ${
                      calc.status === 'Safe' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {calc.rabiWaterIndex >= 99.99 ? '>99' : fmt(calc.rabiWaterIndex)}
                  </div>
                  <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${
                      calc.status === 'Safe'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    {calc.status === 'Safe' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        a) 1.00 से कम — सुरक्षित स्थिति
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5" />
                        b) 1.00 से अधिक — असुरक्षित स्थिति
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Submit Bar */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
            >
              Reset All Inputs
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <Check className="w-4 h-4" />
              {isEditing ? 'Update Water Budget' : 'Save Village Water Budget'}
            </button>
          </div>
        </div>
      </form>
      </>
      )}

      {/* Saved Water Budgets History Table */}
      {!hideSummaryTable && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Saved Village Water Budgets ({waterBudgets.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Click Edit on any saved village budget to open all its inputs and recalculate formulas.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-bold">गाँव & समय</th>
                <th className="py-2.5 px-4 font-bold text-right">क्षेत्रफल / वर्षा</th>
                <th className="py-2.5 px-4 font-bold text-right">3.3 उपलब्ध (Cr L)</th>
                <th className="py-2.5 px-4 font-bold text-right">5.5 खरीफ (Cr L)</th>
                <th className="py-2.5 px-4 font-bold text-right">6.4 रबी+गर्मी (Cr L)</th>
                <th className="py-2.5 px-4 font-bold text-right">6.5 शेष/कमी (Cr L)</th>
                <th className="py-2.5 px-4 font-bold text-center">6.6 सूचकांक & निष्कर्ष</th>
                <th className="py-2.5 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {waterBudgets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No village water budgets saved yet. Enter your village figures above to calculate and save.
                  </td>
                </tr>
              ) : (
                waterBudgets.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{w.village}</div>
                      <div className="text-[11px] text-slate-500">{w.monthYear}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      <div>{w.villageAreaHa} हे.</div>
                      <div className="text-[11px] text-slate-500">{w.rainfallMm} मिमी</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-blue-700">
                      {fmt(w.totalAvailableWater)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-700">
                      {fmt(w.kharifTotalWater)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-amber-700">
                      {fmt(w.rabiSummerTotalWater)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-bold ${
                        w.finalWaterBalance < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {fmt(w.finalWaterBalance)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                          w.status === 'Safe'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {fmt(w.rabiWaterIndex)} ·{' '}
                        {w.status === 'Safe' ? 'सुरक्षित' : 'असुरक्षित'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingRecord(w)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                          title="View full water budget details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit(w)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                          title="Load & edit budget"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(w.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          title="Delete budget"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      <RecordDetailModal
        isOpen={!!viewingRecord}
        onClose={() => setViewingRecord(null)}
        title={viewingRecord ? `Water Budget — ${viewingRecord.village}` : ''}
        subtitle={viewingRecord ? `${viewingRecord.monthYear} · Status: ${viewingRecord.status}` : undefined}
        record={viewingRecord}
        onEdit={
          viewingRecord
            ? () => {
                const rec = viewingRecord;
                setViewingRecord(null);
                handleEdit(rec);
              }
            : undefined
        }
      />
    </div>
  );
}
