/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Beneficiary, LandRecord, VillageType } from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { canEditRecordForProfile } from '../lib/roles';
import { isSelfHeadRelation, resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import RecordDetailModal from './RecordDetailModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  BENEFICIARY_CATEGORY_OPTIONS,
  FOREST_REVENUE_LAND_OPTIONS,
  GENDER_OPTIONS,
  IRRIGATION_SOURCE_OPTIONS,
  IRRIGATION_STATUS_OPTIONS,
  KHARIF_CROP_OPTIONS,
  LAND_SLOPE_OPTIONS,
  LAND_TYPE_OPTIONS,
  MICRO_IRRIGATION_OPTIONS,
  OWNERSHIP_TYPE_OPTIONS,
  RABI_CROP_OPTIONS,
  SOIL_TYPE_OPTIONS,
  ZAYADI_CROP_OPTIONS,
  AREA_TOLERANCE_HA,
  computeAutoSeasonFallow,
  formatAreaFixed,
  formatAreaValue,
  hasNumericInput,
  isNegativeNumericInput,
  normalizeLinkedCategory,
  normalizeLinkedGender,
  parseAreaValue,
  validateIrrigationAreaBreakdown,
  validateSeasonalLandAreas,
  validateTotalLandHolding,
} from '../lib/landRecordsRules';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Download,
  Droplets,
  Edit2,
  Eye,
  Filter,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Trash2,
  Trees,
  UserCheck,
  X,
} from 'lucide-react';

interface LandRecordsFormProps {
  landRecords: LandRecord[];
  beneficiaries: Beneficiary[];
  onAdd: (record: LandRecord) => void | Promise<void>;
  onUpdate: (record: LandRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: LandRecord | null;
  onClearExternalEdit?: () => void;
}

type SeasonKey = 'kharif' | 'rabi' | 'zayad';

const LAND_RECORDS_DROPDOWN_FIELDS = [
  { fieldKey: 'land_ownership_type', label: 'Ownership Type' },
  { fieldKey: 'land_type', label: 'Land Type' },
  { fieldKey: 'land_soil_type', label: 'Soil Type' },
  { fieldKey: 'land_irrigation_source', label: 'Irrigation Source' },
  { fieldKey: 'land_irrigation_status', label: 'Irrigation Status' },
  { fieldKey: 'land_micro_irrigation', label: 'Irrigation Method' },
  { fieldKey: 'land_kharif_crops', label: 'Major Kharif Crops' },
  { fieldKey: 'land_rabi_crops', label: 'Major Rabi Crops' },
  { fieldKey: 'land_zayadi_crops', label: 'Major Zayadi Crops' },
  { fieldKey: 'land_slope', label: 'Land Slope / Topography' },
  { fieldKey: 'land_forest_revenue_type', label: 'Forest / Revenue Land Type' },
  { fieldKey: 'land_gender', label: 'Gender' },
  { fieldKey: 'beneficiary_category', label: 'Beneficiary Category' },
];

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

interface MultiSelectDropdownProps {
  fieldKey: string;
  label: string;
  defaultOptions: readonly string[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  searchable?: boolean;
  exclusiveOption?: string;
  disabled?: boolean;
  isOptionDisabled?: (option: string) => boolean;
}

function MultiSelectDropdown({
  fieldKey,
  label,
  defaultOptions,
  selected,
  onChange,
  placeholder = '-- Select options --',
  searchable = false,
  exclusiveOption,
  disabled = false,
  isOptionDisabled,
}: MultiSelectDropdownProps) {
  const { getOptions, canManageDropdowns, addDropdownOption } = usePortalConfig();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [newOptText, setNewOptText] = useState('');
  const [savingOpt, setSavingOpt] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const allOptions = useMemo(() => {
    const base = getOptions(fieldKey, [...defaultOptions]);
    const extraSelected = selected.filter(
      (s) => !base.some((b) => b.toLowerCase() === s.toLowerCase())
    );
    return [...extraSelected, ...base];
  }, [getOptions, fieldKey, defaultOptions, selected]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, query]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggleItem = (opt: string) => {
    const exists = selected.includes(opt);
    if (exists) {
      onChange(selected.filter((item) => item !== opt));
      return;
    }
    if (isOptionDisabled && isOptionDisabled(opt)) {
      return;
    }
    if (exclusiveOption) {
      if (opt === exclusiveOption) {
        onChange([exclusiveOption]);
        return;
      }
      onChange([...selected.filter((item) => item !== exclusiveOption), opt]);
      return;
    }
    onChange([...selected, opt]);
  };

  const handleAddCustomOption = async () => {
    const clean = newOptText.trim();
    if (!clean || savingOpt) return;
    setSavingOpt(true);
    try {
      const ok = await addDropdownOption(fieldKey, clean);
      if (ok) {
        if (!selected.includes(clean)) {
          toggleItem(clean);
        }
        setNewOptText('');
        setAdding(false);
      }
    } finally {
      setSavingOpt(false);
    }
  };

  const showSearch = searchable || allOptions.length > 6;

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-xs font-semibold text-slate-700 truncate">
          {label}
        </label>
        <div className="flex items-center gap-2 shrink-0">
          {selected.length > 0 && (
            <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
              {selected.length} selected
            </span>
          )}
          {canManageDropdowns && !disabled && (
            <button
              type="button"
              onClick={() => {
                setOpen(true);
                setAdding((prev) => !prev);
              }}
              className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-0.5"
              title={`Add custom option for ${label}`}
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg border text-left text-sm flex items-center justify-between gap-2 transition ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
            : open
              ? 'bg-white border-blue-500 ring-2 ring-blue-500/20'
              : 'bg-white border-slate-300 hover:border-slate-400'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
          {selected.length === 0 ? (
            <span className="text-slate-400 text-sm truncate">{placeholder}</span>
          ) : (
            <>
              {selected.slice(0, 3).map((item) => (
                <span
                  key={item}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-medium max-w-[175px] ${
                    disabled
                      ? 'bg-slate-200/80 border-slate-300 text-slate-700'
                      : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  <span className="truncate">{item}</span>
                  {!disabled && (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onChange(selected.filter((x) => x !== item));
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          ev.stopPropagation();
                          onChange(selected.filter((x) => x !== item));
                        }
                      }}
                      className="text-blue-500 hover:text-rose-600 cursor-pointer shrink-0"
                      title={`Remove ${item}`}
                    >
                      <X className="w-3 h-3" />
                    </span>
                  )}
                </span>
              ))}
              {selected.length > 3 && (
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                  +{selected.length - 3} more
                </span>
              )}
            </>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            open && !disabled ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>

      {open && !disabled && (
        <div className="absolute left-0 right-0 mt-1.5 z-30 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="p-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
            {showSearch && (
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${label.toLowerCase()}...`}
                    className="w-full pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    autoFocus
                  />
                </div>
              </div>
            )}

            {adding && canManageDropdowns && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newOptText}
                  onChange={(e) => setNewOptText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddCustomOption();
                    }
                  }}
                  placeholder={`Add new ${label} option...`}
                  className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-lg border border-blue-300 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="button"
                  disabled={savingOpt || !newOptText.trim()}
                  onClick={() => void handleAddCustomOption()}
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Check className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 font-medium">
                Multi-select ({selected.length} chosen)
              </span>
              <div className="flex items-center gap-2.5">
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="font-semibold text-rose-600 hover:text-rose-700"
                  >
                    Clear All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 p-1">
            {filteredOptions.map((opt) => {
              const checked = selected.includes(opt);
              const optBlocked = Boolean(isOptionDisabled && isOptionDisabled(opt) && !checked);
              return (
                <label
                  key={opt}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs transition select-none ${
                    optBlocked
                      ? 'opacity-50 text-slate-400 cursor-not-allowed'
                      : checked
                        ? 'bg-blue-50 text-blue-950 font-semibold cursor-pointer'
                        : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={optBlocked}
                    onChange={() => toggleItem(opt)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:cursor-not-allowed shrink-0"
                  />
                  <span className="leading-snug flex-1">{opt}</span>
                  {checked && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                </label>
              );
            })}
            {filteredOptions.length === 0 && (
              <div className="py-4 text-center text-xs text-slate-400">
                No matching option found.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LandRecordsForm({
  landRecords,
  beneficiaries,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: LandRecordsFormProps) {
  const { profile, permissions } = useAuth();
  const { organizations, scopedProjects } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editId, setEditId] = useState<string | null>(null);

  // Linked Beneficiary Register fields
  const [familyUniqueId, setFamilyUniqueId] = useState('');
  const [uniqueId, setUniqueId] = useState('');
  const [farmerName, setFarmerName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'' | 'Male' | 'Female' | 'Other'>('');
  const [category, setCategory] = useState('');

  // Parcel & agricultural fields
  const [ownershipType, setOwnershipType] = useState('Self-owned Land');
  const [khasraNumber, setKhasraNumber] = useState('');
  const [landType, setLandType] = useState('Irrigated');
  const [soilTypes, setSoilTypes] = useState<string[]>([]);

  const [totalLandHoldingHa, setTotalLandHoldingHa] = useState('');
  const [cultivableAreaHa, setCultivableAreaHa] = useState('0.00');
  const [netSownAreaHa, setNetSownAreaHa] = useState('0.00');
  const [kharifSownAreaHa, setKharifSownAreaHa] = useState('0.00');
  const [kharifFallowLandHa, setKharifFallowLandHa] = useState('0.00');
  const [rabiSownAreaHa, setRabiSownAreaHa] = useState('0.00');
  const [rabiFallowLandHa, setRabiFallowLandHa] = useState('0.00');
  const [zayadSownAreaHa, setZayadSownAreaHa] = useState('0.00');
  const [zayadFallowLandHa, setZayadFallowLandHa] = useState('0.00');
  const [manualFallow, setManualFallow] = useState<Record<SeasonKey, boolean>>({
    kharif: false,
    rabi: false,
    zayad: false,
  });

  const [irrigationSources, setIrrigationSources] = useState<string[]>([]);
  const [irrigationSourceAreas, setIrrigationSourceAreas] = useState<Record<string, string>>({});
  const [irrigationStatus, setIrrigationStatus] = useState('Fully Irrigated');
  const [majorKharifCrops, setMajorKharifCrops] = useState<string[]>([]);
  const [majorRabiCrops, setMajorRabiCrops] = useState<string[]>([]);
  const [horticulturePlantationAreaHa, setHorticulturePlantationAreaHa] = useState('0.00');
  const [majorZayadiCrops, setMajorZayadiCrops] = useState<string[]>([]);
  const [microIrrigationSystems, setMicroIrrigationSystems] = useState<string[]>([]);
  const [irrigationMethodAreas, setIrrigationMethodAreas] = useState<Record<string, string>>({});
  const [landSlope, setLandSlope] = useState('Flat');
  const [forestRevenueLandType, setForestRevenueLandType] = useState('Private Revenue Land');
  const [existingTreesCount, setExistingTreesCount] = useState('0');
  const [fodderPastureAreaHa, setFodderPastureAreaHa] = useState('0.00');
  const [barrenWastelandNonAgriAreaHa, setBarrenWastelandNonAgriAreaHa] = useState('0.00');
  const [bushesScrubLandAreaHa, setBushesScrubLandAreaHa] = useState('0.00');
  const [stonyLandAreaHa, setStonyLandAreaHa] = useState('0.00');
  const [cultivableWastelandAreaHa, setCultivableWastelandAreaHa] = useState('0.00');
  const [organicFarmingAreaHa, setOrganicFarmingAreaHa] = useState('0.00');
  const [gpsCoordinates, setGpsCoordinates] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [continueAnotherNotice, setContinueAnotherNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingAction, setSavingAction] = useState<'save' | 'saveAndAnother' | null>(null);
  const saveAndFillAnotherRef = useRef(false);
  const khasraInputRef = useRef<HTMLInputElement | null>(null);

  // Table state
  const [tableSearch, setTableSearch] = useState('');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [familyFilter, setFamilyFilter] = useState('ALL');
  const [viewRecord, setViewRecord] = useState<LandRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LandRecord | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{ expression: string; answer: number }>(() =>
    generateDeleteMathCaptcha()
  );
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState('');

  const beneficiaryByUniqueId = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    for (const b of beneficiaries) {
      const key = (b.uniqueId || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, b);
      }
    }
    return map;
  }, [beneficiaries]);

  const scopedBeneficiariesForDropdown = useMemo(() => {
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

  const beneficiariesByFamilyId = useMemo(() => {
    const map = new Map<string, Beneficiary[]>();
    for (const b of beneficiaries) {
      const famId = resolveBeneficiaryFamilyUniqueId(b).trim().toUpperCase();
      if (!famId) continue;
      const list = map.get(famId) || [];
      list.push(b);
      map.set(famId, list);
    }
    return map;
  }, [beneficiaries]);

  const familyDropdownOptions = useMemo(() => {
    const grouped = new Map<
      string,
      { familyId: string; headName: string; count: number; hasHead: boolean }
    >();
    for (const b of scopedBeneficiariesForDropdown) {
      const famId = resolveBeneficiaryFamilyUniqueId(b).trim().toUpperCase();
      if (!famId) continue;
      const isHead = isSelfHeadRelation(b.relationWithHead);
      const existing = grouped.get(famId);
      if (!existing) {
        grouped.set(famId, {
          familyId: famId,
          headName: b.name || '',
          count: 1,
          hasHead: isHead,
        });
      } else {
        existing.count += 1;
        if (isHead && !existing.hasHead) {
          existing.headName = b.name || existing.headName;
          existing.hasHead = true;
        }
      }
    }
    return Array.from(grouped.values()).sort((a, b) =>
      a.familyId.localeCompare(b.familyId)
    );
  }, [scopedBeneficiariesForDropdown]);

  const quickSelectBeneficiaries = useMemo(() => {
    const famKey = familyUniqueId.trim().toUpperCase();
    if (!famKey) return scopedBeneficiariesForDropdown;
    const scopedMatches = scopedBeneficiariesForDropdown.filter(
      (b) => resolveBeneficiaryFamilyUniqueId(b).trim().toUpperCase() === famKey
    );
    if (scopedMatches.length > 0) return scopedMatches;
    return beneficiariesByFamilyId.get(famKey) || [];
  }, [scopedBeneficiariesForDropdown, beneficiariesByFamilyId, familyUniqueId]);

  const seasonalValidation = useMemo(
    () =>
      validateSeasonalLandAreas({
        cultivableAreaHa,
        kharifSownAreaHa,
        kharifFallowLandHa,
        rabiSownAreaHa,
        rabiFallowLandHa,
        zayadSownAreaHa,
        zayadFallowLandHa,
      }),
    [
      cultivableAreaHa,
      kharifSownAreaHa,
      kharifFallowLandHa,
      rabiSownAreaHa,
      rabiFallowLandHa,
      zayadSownAreaHa,
      zayadFallowLandHa,
    ]
  );

  const totalHoldingValidation = useMemo(
    () =>
      validateTotalLandHolding({
        totalLandHoldingHa,
        netSownAreaHa,
        horticulturePlantationAreaHa,
        fodderPastureAreaHa,
        cultivableWastelandAreaHa,
        barrenWastelandNonAgriAreaHa,
        cultivableAreaHa,
      }),
    [
      totalLandHoldingHa,
      netSownAreaHa,
      horticulturePlantationAreaHa,
      fodderPastureAreaHa,
      cultivableWastelandAreaHa,
      barrenWastelandNonAgriAreaHa,
      cultivableAreaHa,
    ]
  );

  const cultivableValidation = useMemo(() => {
    const cultivable = Number(parseAreaValue(cultivableAreaHa).toFixed(4));
    const total = Number(parseAreaValue(totalLandHoldingHa).toFixed(4));
    const hasInput = hasNumericInput(cultivableAreaHa) || hasNumericInput(totalLandHoldingHa);
    const valid = !hasInput || cultivable - total <= AREA_TOLERANCE_HA;
    const error = valid
      ? null
      : `Cultivable Area (${formatAreaFixed(cultivable)} ha) cannot exceed Total Land Holding (${formatAreaFixed(total)} ha).`;
    return { valid, error, cultivable, total, hasInput };
  }, [cultivableAreaHa, totalLandHoldingHa]);

  const netSownValidation = useMemo(() => {
    const netSown = Number(parseAreaValue(netSownAreaHa).toFixed(4));
    const cultivable = Number(parseAreaValue(cultivableAreaHa).toFixed(4));
    const hasInput = hasNumericInput(netSownAreaHa);
    const valid = !hasInput || netSown - cultivable <= AREA_TOLERANCE_HA;
    const error = valid
      ? null
      : `Net Sown Area (${formatAreaFixed(netSown)} ha) cannot exceed Cultivable Area (${formatAreaFixed(cultivable)} ha).`;
    return { valid, error, netSown, cultivable, hasInput };
  }, [netSownAreaHa, cultivableAreaHa]);

  const organicValidation = useMemo(() => {
    const organic = Number(parseAreaValue(organicFarmingAreaHa).toFixed(4));
    const cultivable = Number(parseAreaValue(cultivableAreaHa).toFixed(4));
    const hasInput = hasNumericInput(organicFarmingAreaHa);
    const valid = !hasInput || organic - cultivable <= AREA_TOLERANCE_HA;
    const error = valid
      ? null
      : `Organic / Natural Farming Area (${formatAreaFixed(organic)} ha) cannot exceed Cultivable Area (${formatAreaFixed(cultivable)} ha).`;
    return { valid, error, organic, cultivable, hasInput };
  }, [organicFarmingAreaHa, cultivableAreaHa]);

  const barrenBreakdownValidation = useMemo(() => {
    const barren = Number(parseAreaValue(barrenWastelandNonAgriAreaHa).toFixed(4));
    const bushes = Number(parseAreaValue(bushesScrubLandAreaHa).toFixed(4));
    const stony = Number(parseAreaValue(stonyLandAreaHa).toFixed(4));
    const subtotal = Number((bushes + stony).toFixed(4));
    const valid = barren <= 0 || subtotal - barren <= AREA_TOLERANCE_HA;
    const error = valid
      ? null
      : `Bushes / Scrub Land (${formatAreaFixed(bushes)}) + Stony Land (${formatAreaFixed(stony)}) = ${formatAreaFixed(subtotal)} ha cannot exceed Barren Land / Wasteland / Non-Agri Area (${formatAreaFixed(barren)} ha).`;
    return { valid, error, barren, bushes, stony, subtotal };
  }, [barrenWastelandNonAgriAreaHa, bushesScrubLandAreaHa, stonyLandAreaHa]);

  const treesValidation = useMemo(() => {
    const raw = existingTreesCount.trim();
    if (!raw) return { valid: true, error: null as string | null };
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
      return {
        valid: false,
        error: 'Number of Existing Fruit / Timber Trees must be a non-negative integer.',
      };
    }
    return { valid: true, error: null as string | null };
  }, [existingTreesCount]);

  const negativeAreaErrors = useMemo(() => {
    const map: Record<string, string> = {};
    const checks: Array<[string, string, string]> = [
      ['totalLandHoldingHa', totalLandHoldingHa, 'Total Land Holding (ha)'],
      ['cultivableAreaHa', cultivableAreaHa, 'Cultivable Area (ha)'],
      ['netSownAreaHa', netSownAreaHa, 'Net Sown Area (ha)'],
      ['kharifSownAreaHa', kharifSownAreaHa, 'Kharif Sown Area (ha)'],
      ['rabiSownAreaHa', rabiSownAreaHa, 'Rabi Sown Area (ha)'],
      ['zayadSownAreaHa', zayadSownAreaHa, 'Zayad Sown Area (ha)'],
      ['horticulturePlantationAreaHa', horticulturePlantationAreaHa, 'Horticulture / Plantation Area (ha)'],
      ['fodderPastureAreaHa', fodderPastureAreaHa, 'Fodder / Pasture Area (ha)'],
      ['barrenWastelandNonAgriAreaHa', barrenWastelandNonAgriAreaHa, 'Barren Land / Wasteland / Non-Agri Area (ha)'],
      ['bushesScrubLandAreaHa', bushesScrubLandAreaHa, 'a. Bushes / Scrub Land (ha)'],
      ['stonyLandAreaHa', stonyLandAreaHa, 'b. Stony Land (ha)'],
      ['cultivableWastelandAreaHa', cultivableWastelandAreaHa, 'Cultivable / Culturable Wasteland (ha)'],
      ['organicFarmingAreaHa', organicFarmingAreaHa, 'Organic / Natural Farming Area (ha)'],
    ];
    for (const [key, val, label] of checks) {
      if (isNegativeNumericInput(val)) {
        map[key] = `${label} must be >= 0.`;
      }
    }
    return map;
  }, [
    totalLandHoldingHa,
    cultivableAreaHa,
    netSownAreaHa,
    kharifSownAreaHa,
    rabiSownAreaHa,
    zayadSownAreaHa,
    horticulturePlantationAreaHa,
    fodderPastureAreaHa,
    barrenWastelandNonAgriAreaHa,
    bushesScrubLandAreaHa,
    stonyLandAreaHa,
    cultivableWastelandAreaHa,
    organicFarmingAreaHa,
  ]);

  const hasSection3Errors =
    Object.keys(negativeAreaErrors).length > 0 ||
    !treesValidation.valid ||
    !cultivableValidation.valid ||
    !netSownValidation.valid ||
    !organicValidation.valid ||
    !seasonalValidation.valid ||
    !barrenBreakdownValidation.valid ||
    (totalHoldingValidation.hasAnyInput && !totalHoldingValidation.valid);

  // Keep workspace defaults synced when not editing
  useEffect(() => {
    if (editId) return;
    setProjectGeo((prev) => resolveGeoSelection(prev));
  }, [resolveGeoSelection, editId]);

  const handleCultivableChange = (nextCultivable: string) => {
    setCultivableAreaHa(nextCultivable);
    setKharifFallowLandHa(computeAutoSeasonFallow(nextCultivable, kharifSownAreaHa));
    setRabiFallowLandHa(computeAutoSeasonFallow(nextCultivable, rabiSownAreaHa));
    setZayadFallowLandHa(computeAutoSeasonFallow(nextCultivable, zayadSownAreaHa));
  };

  const handleSeasonSownChange = (season: SeasonKey, nextSown: string) => {
    setManualFallow((prev) => ({ ...prev, [season]: false }));
    const autoFallow = computeAutoSeasonFallow(cultivableAreaHa, nextSown);
    if (season === 'kharif') {
      setKharifSownAreaHa(nextSown);
      setKharifFallowLandHa(autoFallow);
    } else if (season === 'rabi') {
      setRabiSownAreaHa(nextSown);
      setRabiFallowLandHa(autoFallow);
    } else {
      setZayadSownAreaHa(nextSown);
      setZayadFallowLandHa(autoFallow);
    }
  };

  const isLandTypeIrrigated = landType.trim().toLowerCase() === 'irrigated';
  const isLandTypeUnirrigated = landType.trim().toLowerCase() === 'unirrigated';
  const effectiveIrrigationStatus = isLandTypeUnirrigated
    ? 'Unirrigated'
    : irrigationStatus;
  const isIrrigationStatusUnirrigated =
    effectiveIrrigationStatus.trim().toLowerCase() === 'unirrigated';
  const normEffectiveIrrigationStatus = effectiveIrrigationStatus.trim().toLowerCase();
  const isIrrigationStatusFullyOrPartially =
    normEffectiveIrrigationStatus === 'fully irrigated' ||
    normEffectiveIrrigationStatus === 'partially irrigated';

  const effectiveIrrigationSources = useMemo(
    () => (isIrrigationStatusUnirrigated ? ['Rainfed'] : irrigationSources),
    [isIrrigationStatusUnirrigated, irrigationSources]
  );

  const effectiveIrrigationMethods = useMemo(
    () => (isIrrigationStatusUnirrigated ? ['None'] : microIrrigationSystems),
    [isIrrigationStatusUnirrigated, microIrrigationSystems]
  );

  const syncAreaMap = (
    prev: Record<string, string>,
    selectedItems: string[],
    zeroValueKeys: string[] = []
  ): Record<string, string> => {
    const zeroSet = new Set(zeroValueKeys.map((k) => k.trim().toLowerCase()));
    const next: Record<string, string> = {};
    for (const item of selectedItems) {
      if (zeroSet.has(item.trim().toLowerCase())) {
        next[item] = '0.00';
      } else if (Object.prototype.hasOwnProperty.call(prev, item)) {
        next[item] = prev[item];
      } else {
        next[item] = '0.00';
      }
    }
    return next;
  };

  const buildSanitizedAreaMap = (
    selectedItems: string[],
    areaMap: Record<string, string>,
    zeroValueKeys: string[] = []
  ): Record<string, number> => {
    const zeroSet = new Set(zeroValueKeys.map((k) => k.trim().toLowerCase()));
    const out: Record<string, number> = {};
    for (const item of selectedItems) {
      if (zeroSet.has(item.trim().toLowerCase())) {
        out[item] = 0;
      } else {
        out[item] = Number(parseAreaValue(areaMap[item]).toFixed(4));
      }
    }
    return out;
  };

  const formatAreaBreakdownCsv = (map?: Record<string, number> | null): string => {
    if (!map || typeof map !== 'object') return '';
    return Object.entries(map)
      .map(([k, v]) => `${k}: ${formatAreaValue(Number(v) || 0)} ha`)
      .join('; ');
  };

  const sourceAreaValidation = useMemo(
    () =>
      validateIrrigationAreaBreakdown({
        label: 'Irrigation Source',
        selectedItems: effectiveIrrigationSources,
        areaMap: irrigationSourceAreas,
        netSownAreaHa,
      }),
    [effectiveIrrigationSources, irrigationSourceAreas, netSownAreaHa]
  );

  const methodAreaValidation = useMemo(
    () =>
      validateIrrigationAreaBreakdown({
        label: 'Irrigation Method',
        selectedItems: effectiveIrrigationMethods,
        areaMap: irrigationMethodAreas,
        netSownAreaHa,
        zeroValueKeys: ['None'],
      }),
    [effectiveIrrigationMethods, irrigationMethodAreas, netSownAreaHa]
  );

  const applyIrrigationStatus = (nextStatus: string) => {
    const nextNorm = nextStatus.trim().toLowerCase();
    const nextIsUnirrigated = nextNorm === 'unirrigated';
    const nextIsFullyOrPartially =
      nextNorm === 'fully irrigated' || nextNorm === 'partially irrigated';
    setIrrigationStatus(nextStatus);
    if (nextIsUnirrigated) {
      setIrrigationSources(['Rainfed']);
      setIrrigationSourceAreas((prev) => ({
        Rainfed: prev.Rainfed ?? '0.00',
      }));
      setMicroIrrigationSystems(['None']);
      setIrrigationMethodAreas({ None: '0.00' });
    } else if (nextIsFullyOrPartially) {
      const nextSources = irrigationSources.filter(
        (item) => item.trim().toLowerCase() !== 'rainfed'
      );
      const nextMethods = microIrrigationSystems.filter(
        (item) => item.trim().toLowerCase() !== 'none'
      );
      setIrrigationSources(nextSources);
      setIrrigationSourceAreas((prev) => syncAreaMap(prev, nextSources));
      setMicroIrrigationSystems(nextMethods);
      setIrrigationMethodAreas((prev) => syncAreaMap(prev, nextMethods, ['None']));
    }
  };

  const handleLandTypeChange = (nextLandType: string) => {
    setLandType(nextLandType);
    const normalized = nextLandType.trim().toLowerCase();
    if (normalized === 'unirrigated') {
      applyIrrigationStatus('Unirrigated');
    } else if (
      normalized === 'irrigated' &&
      irrigationStatus.trim().toLowerCase() === 'unirrigated'
    ) {
      applyIrrigationStatus('Fully Irrigated');
    }
  };

  const handleSeasonFallowChange = (season: SeasonKey, nextFallow: string) => {
    const isManual = nextFallow.trim() !== '';
    setManualFallow((prev) => ({ ...prev, [season]: isManual }));
    if (season === 'kharif') setKharifFallowLandHa(nextFallow);
    else if (season === 'rabi') setRabiFallowLandHa(nextFallow);
    else setZayadFallowLandHa(nextFallow);
  };

  const clearLinkedBeneficiary = () => {
    setFamilyUniqueId('');
    setUniqueId('');
    setFarmerName('');
    setFatherHusbandName('');
    setGender('');
    setCategory('');
    setContinueAnotherNotice(null);
  };

  const resetForm = (keepGeo = true, keepBeneficiary = false) => {
    setEditId(null);
    if (!keepGeo) {
      setProjectGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    }
    if (!keepBeneficiary) {
      clearLinkedBeneficiary();
    }
    setOwnershipType('Self-owned Land');
    setKhasraNumber('');
    setLandType('Irrigated');
    setSoilTypes([]);
    setTotalLandHoldingHa('');
    setCultivableAreaHa('0.00');
    setNetSownAreaHa('0.00');
    setKharifSownAreaHa('0.00');
    setKharifFallowLandHa('0.00');
    setRabiSownAreaHa('0.00');
    setRabiFallowLandHa('0.00');
    setZayadSownAreaHa('0.00');
    setZayadFallowLandHa('0.00');
    setManualFallow({ kharif: false, rabi: false, zayad: false });
    setIrrigationSources([]);
    setIrrigationSourceAreas({});
    setIrrigationStatus('Fully Irrigated');
    setMajorKharifCrops([]);
    setMajorRabiCrops([]);
    setHorticulturePlantationAreaHa('0.00');
    setMajorZayadiCrops([]);
    setMicroIrrigationSystems([]);
    setIrrigationMethodAreas({});
    setLandSlope('Flat');
    setForestRevenueLandType('Private Revenue Land');
    setExistingTreesCount('0');
    setFodderPastureAreaHa('0.00');
    setBarrenWastelandNonAgriAreaHa('0.00');
    setBushesScrubLandAreaHa('0.00');
    setStonyLandAreaHa('0.00');
    setCultivableWastelandAreaHa('0.00');
    setOrganicFarmingAreaHa('0.00');
    setGpsCoordinates('');
    setFormError(null);
    setGpsNotice(null);
    if (!keepBeneficiary) {
      setContinueAnotherNotice(null);
    }
    onClearExternalEdit?.();
  };

  const populateForEdit = (rec: LandRecord) => {
    const matchedMaster = rec.uniqueId
      ? beneficiaryByUniqueId.get(rec.uniqueId.trim().toLowerCase())
      : undefined;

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
    const resolvedEditFamilyId = matchedMaster
      ? resolveBeneficiaryFamilyUniqueId(matchedMaster)
      : rec.familyUniqueId ||
        (rec.uniqueId ? resolveBeneficiaryFamilyUniqueId({ uniqueId: rec.uniqueId }) : '');
    setFamilyUniqueId(resolvedEditFamilyId.trim().toUpperCase());
    setUniqueId(rec.uniqueId || matchedMaster?.uniqueId || '');
    setFarmerName(rec.farmerName || matchedMaster?.name || '');
    setFatherHusbandName(rec.fatherHusbandName || matchedMaster?.fatherHusbandName || '');
    setGender(
      normalizeLinkedGender(matchedMaster?.gender || rec.gender || '') as
        | ''
        | 'Male'
        | 'Female'
        | 'Other'
    );
    setCategory(normalizeLinkedCategory(matchedMaster?.category || rec.category || ''));
    setOwnershipType(rec.ownershipType || 'Self-owned Land');
    setKhasraNumber(rec.khasraNumber || '');
    const recLandType = rec.landType || 'Irrigated';
    setLandType(recLandType);
    setSoilTypes(Array.isArray(rec.soilTypes) ? rec.soilTypes : []);
    setTotalLandHoldingHa(String(rec.totalLandHoldingHa ?? ''));
    setCultivableAreaHa(
      rec.cultivableAreaHa === undefined || rec.cultivableAreaHa === null
        ? '0.00'
        : String(rec.cultivableAreaHa)
    );
    setNetSownAreaHa(
      rec.netSownAreaHa === undefined || rec.netSownAreaHa === null
        ? '0.00'
        : String(rec.netSownAreaHa)
    );
    setKharifSownAreaHa(
      rec.kharifSownAreaHa === undefined || rec.kharifSownAreaHa === null
        ? '0.00'
        : String(rec.kharifSownAreaHa)
    );
    setKharifFallowLandHa(
      computeAutoSeasonFallow(rec.cultivableAreaHa ?? 0, rec.kharifSownAreaHa ?? 0)
    );
    setRabiSownAreaHa(
      rec.rabiSownAreaHa === undefined || rec.rabiSownAreaHa === null
        ? '0.00'
        : String(rec.rabiSownAreaHa)
    );
    setRabiFallowLandHa(
      computeAutoSeasonFallow(rec.cultivableAreaHa ?? 0, rec.rabiSownAreaHa ?? 0)
    );
    setZayadSownAreaHa(
      rec.zayadSownAreaHa === undefined || rec.zayadSownAreaHa === null
        ? '0.00'
        : String(rec.zayadSownAreaHa)
    );
    setZayadFallowLandHa(
      computeAutoSeasonFallow(rec.cultivableAreaHa ?? 0, rec.zayadSownAreaHa ?? 0)
    );
    setManualFallow({ kharif: false, rabi: false, zayad: false });
    const recIrrigationStatus =
      recLandType.trim().toLowerCase() === 'unirrigated'
        ? 'Unirrigated'
        : rec.irrigationStatus || 'Fully Irrigated';
    const recIsUnirrigated =
      recIrrigationStatus.trim().toLowerCase() === 'unirrigated';
    const recSources = recIsUnirrigated
      ? ['Rainfed']
      : Array.isArray(rec.irrigationSources)
        ? rec.irrigationSources
        : [];
    const recSourceAreasRaw =
      rec.irrigationSourceAreas && typeof rec.irrigationSourceAreas === 'object'
        ? rec.irrigationSourceAreas
        : {};
    const recSourceAreasMap: Record<string, string> = {};
    for (const src of recSources) {
      const val = recSourceAreasRaw[src];
      recSourceAreasMap[src] =
        val === undefined || val === null || Number.isNaN(Number(val))
          ? '0.00'
          : String(val);
    }
    setIrrigationSources(recSources);
    setIrrigationSourceAreas(recSourceAreasMap);
    setIrrigationStatus(recIrrigationStatus);
    setMajorKharifCrops(Array.isArray(rec.majorKharifCrops) ? rec.majorKharifCrops : []);
    setMajorRabiCrops(Array.isArray(rec.majorRabiCrops) ? rec.majorRabiCrops : []);
    setHorticulturePlantationAreaHa(
      rec.horticulturePlantationAreaHa === undefined || rec.horticulturePlantationAreaHa === null
        ? '0.00'
        : String(rec.horticulturePlantationAreaHa)
    );
    setMajorZayadiCrops(Array.isArray(rec.majorZayadiCrops) ? rec.majorZayadiCrops : []);
    const recMethods = recIsUnirrigated
      ? ['None']
      : Array.isArray(rec.microIrrigationSystems)
        ? rec.microIrrigationSystems
        : [];
    const recMethodAreasRaw =
      rec.irrigationMethodAreas && typeof rec.irrigationMethodAreas === 'object'
        ? rec.irrigationMethodAreas
        : {};
    const recMethodAreasMap: Record<string, string> = {};
    for (const method of recMethods) {
      if (method.trim().toLowerCase() === 'none') {
        recMethodAreasMap[method] = '0.00';
      } else {
        const val = recMethodAreasRaw[method];
        recMethodAreasMap[method] =
          val === undefined || val === null || Number.isNaN(Number(val))
            ? '0.00'
            : String(val);
      }
    }
    setMicroIrrigationSystems(recMethods);
    setIrrigationMethodAreas(recMethodAreasMap);
    setLandSlope(rec.landSlope || 'Flat');
    setForestRevenueLandType(rec.forestRevenueLandType || 'Private Revenue Land');
    setExistingTreesCount(
      rec.existingTreesCount === undefined || rec.existingTreesCount === null
        ? '0'
        : String(Math.max(0, Math.round(Number(rec.existingTreesCount) || 0)))
    );
    setFodderPastureAreaHa(
      rec.fodderPastureAreaHa === undefined || rec.fodderPastureAreaHa === null
        ? '0.00'
        : String(rec.fodderPastureAreaHa)
    );
    setBarrenWastelandNonAgriAreaHa(
      rec.barrenWastelandNonAgriAreaHa === undefined || rec.barrenWastelandNonAgriAreaHa === null
        ? '0.00'
        : String(rec.barrenWastelandNonAgriAreaHa)
    );
    setBushesScrubLandAreaHa(
      rec.bushesScrubLandAreaHa === undefined || rec.bushesScrubLandAreaHa === null
        ? '0.00'
        : String(rec.bushesScrubLandAreaHa)
    );
    setStonyLandAreaHa(
      rec.stonyLandAreaHa === undefined || rec.stonyLandAreaHa === null
        ? '0.00'
        : String(rec.stonyLandAreaHa)
    );
    setCultivableWastelandAreaHa(
      rec.cultivableWastelandAreaHa === undefined || rec.cultivableWastelandAreaHa === null
        ? '0.00'
        : String(rec.cultivableWastelandAreaHa)
    );
    setOrganicFarmingAreaHa(
      rec.organicFarmingAreaHa === undefined || rec.organicFarmingAreaHa === null
        ? '0.00'
        : String(rec.organicFarmingAreaHa)
    );
    setGpsCoordinates(rec.gpsCoordinates || '');
    setFormError(null);
    setGpsNotice(null);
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

  const linkedBeneficiary = useMemo(() => {
    const key = uniqueId.trim().toLowerCase();
    if (!key) return null;
    return beneficiaryByUniqueId.get(key) || null;
  }, [beneficiaryByUniqueId, uniqueId]);

  const linkedFamilyUniqueId = useMemo(() => {
    if (linkedBeneficiary) {
      return resolveBeneficiaryFamilyUniqueId(linkedBeneficiary).trim().toUpperCase();
    }
    const famKey = familyUniqueId.trim().toUpperCase();
    if (famKey && beneficiariesByFamilyId.has(famKey)) {
      return famKey;
    }
    return '';
  }, [linkedBeneficiary, familyUniqueId, beneficiariesByFamilyId]);

  const linkedGenderValue = linkedBeneficiary
    ? normalizeLinkedGender(linkedBeneficiary.gender)
    : '';
  const linkedCategoryValue = linkedBeneficiary
    ? normalizeLinkedCategory(linkedBeneficiary.category)
    : '';

  useEffect(() => {
    if (!linkedBeneficiary) return;
    const resolvedFam = resolveBeneficiaryFamilyUniqueId(linkedBeneficiary)
      .trim()
      .toUpperCase();
    if (resolvedFam && familyUniqueId.trim().toUpperCase() !== resolvedFam) {
      setFamilyUniqueId(resolvedFam);
    }
    if (linkedBeneficiary.name && farmerName !== linkedBeneficiary.name) {
      setFarmerName(linkedBeneficiary.name);
    }
    if (
      linkedBeneficiary.fatherHusbandName &&
      fatherHusbandName !== linkedBeneficiary.fatherHusbandName
    ) {
      setFatherHusbandName(linkedBeneficiary.fatherHusbandName);
    }
    if (linkedGenderValue && gender !== linkedGenderValue) {
      setGender(linkedGenderValue as '' | 'Male' | 'Female' | 'Other');
    }
    if (linkedCategoryValue && category !== linkedCategoryValue) {
      setCategory(linkedCategoryValue);
    }
  }, [
    linkedBeneficiary,
    linkedGenderValue,
    linkedCategoryValue,
    familyUniqueId,
    farmerName,
    fatherHusbandName,
    gender,
    category,
  ]);

  const handleBeneficiarySelect = (b: Beneficiary) => {
    const resolvedFam = resolveBeneficiaryFamilyUniqueId(b).trim().toUpperCase();
    setFamilyUniqueId(resolvedFam);
    setUniqueId(b.uniqueId || '');
    setFarmerName(b.name || '');
    setFatherHusbandName(b.fatherHusbandName || '');
    setGender(normalizeLinkedGender(b.gender) as '' | 'Male' | 'Female' | 'Other');
    setCategory(normalizeLinkedCategory(b.category));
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
  };

  const handleFamilySelect = (nextFamilyId: string) => {
    const cleanFam = nextFamilyId.trim().toUpperCase();
    setFamilyUniqueId(cleanFam);
    if (!cleanFam) {
      clearLinkedBeneficiary();
      return;
    }
    const members = beneficiariesByFamilyId.get(cleanFam) || [];
    if (members.length === 1) {
      handleBeneficiarySelect(members[0]);
      return;
    }
    if (members.length > 1) {
      const currentBelongs = members.some(
        (m) => (m.uniqueId || '').trim().toLowerCase() === uniqueId.trim().toLowerCase()
      );
      if (!currentBelongs) {
        setUniqueId('');
        setFarmerName('');
        setFatherHusbandName('');
        setGender('');
        setCategory('');
      }
      const headOrFirst =
        members.find((m) => isSelfHeadRelation(m.relationWithHead)) || members[0];
      setProjectGeo((prev) =>
        resolveGeoSelection({
          organizationId: headOrFirst.organizationId || prev.organizationId,
          organizationName: headOrFirst.organizationName || prev.organizationName,
          projectId: headOrFirst.projectId || prev.projectId,
          projectName: headOrFirst.projectName || prev.projectName,
          stateName: headOrFirst.stateName || prev.stateName,
          districtName: headOrFirst.districtName || prev.districtName,
          tehsilName: headOrFirst.tehsilName || prev.tehsilName,
          blockName: headOrFirst.blockName || prev.blockName,
          clusterName: headOrFirst.clusterName || headOrFirst.cluster || prev.clusterName,
          gramPanchayat: headOrFirst.gramPanchayat || prev.gramPanchayat,
          villageName: headOrFirst.villageName || headOrFirst.village || prev.villageName,
        })
      );
    }
  };

  const handleCaptureGps = () => {
    setGpsNotice(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice(
        'GPS geolocation is not supported in this browser. Please enter Latitude, Longitude manually.'
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setGpsCoordinates(`${lat}, ${lng}`);
      },
      () => {
        setGpsNotice(
          'Unable to read GPS location. Please allow location access or enter Latitude, Longitude manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const keepBeneficiaryForNext = saveAndFillAnotherRef.current;
    saveAndFillAnotherRef.current = false;
    setFormError(null);

    if (organizations.length > 0 && !projectGeo.organizationId?.trim()) {
      setFormError('Please select a Registered Organization first.');
      return;
    }
    if (scopedProjects.length > 0 && !projectGeo.projectId?.trim()) {
      setFormError('Please select a Registered Project first.');
      return;
    }
    const missingGeoFields: string[] = [];
    if (!projectGeo.stateName?.trim()) missingGeoFields.push('State');
    if (!projectGeo.districtName?.trim()) missingGeoFields.push('District');
    if (!projectGeo.tehsilName?.trim()) missingGeoFields.push('Tehsil');
    if (!projectGeo.blockName?.trim()) missingGeoFields.push('Block');
    if (!projectGeo.clusterName?.trim()) missingGeoFields.push('Cluster');
    if (!projectGeo.gramPanchayat?.trim()) missingGeoFields.push('Gram Panchayat');
    const resolvedVillage = (projectGeo.villageName || '').trim() as VillageType;
    if (!resolvedVillage) missingGeoFields.push('Village');
    if (missingGeoFields.length > 0) {
      setFormError(
        `Please select all required Geographic Hierarchy fields: ${missingGeoFields.join(', ')}.`
      );
      return;
    }
    if (!khasraNumber.trim()) {
      setFormError('Please enter Khasra / Survey Number.');
      return;
    }
    if (!hasNumericInput(totalLandHoldingHa)) {
      setFormError('Please enter Total Land Holding (ha).');
      return;
    }
    const firstNegativeError = Object.values(negativeAreaErrors)[0];
    if (firstNegativeError) {
      setFormError(firstNegativeError);
      return;
    }
    if (!treesValidation.valid && treesValidation.error) {
      setFormError(treesValidation.error);
      return;
    }
    if (!cultivableValidation.valid && cultivableValidation.error) {
      setFormError(cultivableValidation.error);
      return;
    }
    if (!totalHoldingValidation.valid && totalHoldingValidation.error) {
      setFormError(totalHoldingValidation.error);
      return;
    }
    if (!netSownValidation.valid && netSownValidation.error) {
      setFormError(netSownValidation.error);
      return;
    }
    if (!organicValidation.valid && organicValidation.error) {
      setFormError(organicValidation.error);
      return;
    }
    if (!seasonalValidation.valid) {
      setFormError(seasonalValidation.errors.join(' '));
      return;
    }
    if (!barrenBreakdownValidation.valid && barrenBreakdownValidation.error) {
      setFormError(barrenBreakdownValidation.error);
      return;
    }
    if (
      isLandTypeIrrigated &&
      irrigationStatus.trim().toLowerCase() === 'unirrigated'
    ) {
      setFormError(
        'Irrigation Status cannot be "Unirrigated" when Land Type is "Irrigated".'
      );
      return;
    }
    if (
      isIrrigationStatusFullyOrPartially &&
      irrigationSources.some((item) => item.trim().toLowerCase() === 'rainfed')
    ) {
      setFormError(
        `Irrigation Source cannot include "Rainfed" when Irrigation Status is "${effectiveIrrigationStatus}".`
      );
      return;
    }
    if (
      isIrrigationStatusFullyOrPartially &&
      microIrrigationSystems.some((item) => item.trim().toLowerCase() === 'none')
    ) {
      setFormError(
        `Irrigation Method cannot include "None" when Irrigation Status is "${effectiveIrrigationStatus}".`
      );
      return;
    }
    if (!sourceAreaValidation.valid && sourceAreaValidation.error) {
      setFormError(sourceAreaValidation.error);
      return;
    }
    if (!methodAreaValidation.valid && methodAreaValidation.error) {
      setFormError(methodAreaValidation.error);
      return;
    }

    const record: LandRecord = {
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
      familyUniqueId: (
        linkedFamilyUniqueId ||
        familyUniqueId.trim() ||
        (uniqueId.trim() ? resolveBeneficiaryFamilyUniqueId({ uniqueId: uniqueId.trim() }) : '')
      ).toUpperCase(),
      uniqueId: uniqueId.trim(),
      farmerName: (linkedBeneficiary?.name || farmerName).trim(),
      fatherHusbandName: (linkedBeneficiary?.fatherHusbandName || fatherHusbandName).trim(),
      gender: (normalizeLinkedGender(linkedGenderValue || gender) || '') as
        | ''
        | 'Male'
        | 'Female'
        | 'Other',
      category: normalizeLinkedCategory(linkedCategoryValue || category),
      ownershipType: ownershipType.trim() || 'Self-owned Land',
      khasraNumber: khasraNumber.trim(),
      landType: landType.trim() || 'Irrigated',
      soilTypes,
      totalLandHoldingHa: parseAreaValue(totalLandHoldingHa),
      cultivableAreaHa: parseAreaValue(cultivableAreaHa),
      netSownAreaHa: parseAreaValue(netSownAreaHa),
      kharifSownAreaHa: parseAreaValue(kharifSownAreaHa),
      kharifFallowLandHa: parseAreaValue(kharifFallowLandHa),
      rabiSownAreaHa: parseAreaValue(rabiSownAreaHa),
      rabiFallowLandHa: parseAreaValue(rabiFallowLandHa),
      zayadSownAreaHa: parseAreaValue(zayadSownAreaHa),
      zayadFallowLandHa: parseAreaValue(zayadFallowLandHa),
      irrigationSources: effectiveIrrigationSources,
      irrigationSourceAreas: buildSanitizedAreaMap(
        effectiveIrrigationSources,
        irrigationSourceAreas
      ),
      irrigationStatus: isLandTypeUnirrigated
        ? 'Unirrigated'
        : irrigationStatus.trim() || 'Fully Irrigated',
      majorKharifCrops,
      majorRabiCrops,
      horticulturePlantationAreaHa: parseAreaValue(horticulturePlantationAreaHa),
      majorZayadiCrops,
      microIrrigationSystems: effectiveIrrigationMethods,
      irrigationMethodAreas: buildSanitizedAreaMap(
        effectiveIrrigationMethods,
        irrigationMethodAreas,
        ['None']
      ),
      landSlope: landSlope.trim() || 'Flat',
      forestRevenueLandType: forestRevenueLandType.trim() || 'Private Revenue Land',
      existingTreesCount: Math.max(0, Math.round(parseAreaValue(existingTreesCount))),
      fodderPastureAreaHa: parseAreaValue(fodderPastureAreaHa),
      barrenWastelandNonAgriAreaHa: parseAreaValue(barrenWastelandNonAgriAreaHa),
      bushesScrubLandAreaHa:
        parseAreaValue(barrenWastelandNonAgriAreaHa) > 0
          ? parseAreaValue(bushesScrubLandAreaHa)
          : 0,
      stonyLandAreaHa:
        parseAreaValue(barrenWastelandNonAgriAreaHa) > 0
          ? parseAreaValue(stonyLandAreaHa)
          : 0,
      cultivableWastelandAreaHa: parseAreaValue(cultivableWastelandAreaHa),
      organicFarmingAreaHa: parseAreaValue(organicFarmingAreaHa),
      gpsCoordinates: gpsCoordinates.trim(),
      createdAt:
        editId
          ? landRecords.find((r) => r.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    setSaving(true);
    setSavingAction(keepBeneficiaryForNext ? 'saveAndAnother' : 'save');
    try {
      if (editId) {
        await onUpdate(record);
      } else {
        await onAdd(record);
      }
      if (keepBeneficiaryForNext) {
        resetForm(true, true);
        setFamilyUniqueId(record.familyUniqueId || '');
        setUniqueId(record.uniqueId);
        setFarmerName(record.farmerName);
        setFatherHusbandName(record.fatherHusbandName);
        setGender(record.gender);
        setCategory(record.category);
        const farmerLabel = [
          record.farmerName,
          record.familyUniqueId ? `Fam: ${record.familyUniqueId}` : '',
          record.uniqueId ? `#${record.uniqueId}` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        setContinueAnotherNotice(
          `Khasra "${record.khasraNumber}" saved. Same farmer${
            farmerLabel ? ` (${farmerLabel})` : ''
          } is pre-filled — enter the next Khasra / Survey Number below.`
        );
        window.setTimeout(() => {
          khasraInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          khasraInputRef.current?.focus();
        }, 60);
      } else {
        resetForm(true, false);
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save Land Record Detail.');
    } finally {
      setSaving(false);
      setSavingAction(null);
    }
  };

  const enrichedRecords = useMemo(
    () =>
      landRecords.map((r) => {
        const matched = r.uniqueId
          ? beneficiaryByUniqueId.get(r.uniqueId.trim().toLowerCase())
          : undefined;
        const resolvedFamilyId = matched
          ? resolveBeneficiaryFamilyUniqueId(matched)
          : r.familyUniqueId ||
            (r.uniqueId ? resolveBeneficiaryFamilyUniqueId({ uniqueId: r.uniqueId }) : '');
        return {
          ...r,
          familyUniqueId: resolvedFamilyId,
          farmerName: r.farmerName || matched?.name || '',
          fatherHusbandName: r.fatherHusbandName || matched?.fatherHusbandName || '',
          gender: normalizeLinkedGender(r.gender || matched?.gender || '') as
            | ''
            | 'Male'
            | 'Female'
            | 'Other',
          category: normalizeLinkedCategory(r.category || matched?.category || ''),
        };
      }),
    [landRecords, beneficiaryByUniqueId]
  );

  const villageOptions = useMemo(
    () =>
      Array.from(
        new Set<string>(enrichedRecords.map((r) => (r.village || '').trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [enrichedRecords]
  );

  const familyOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of enrichedRecords) {
      if (r.familyUniqueId) {
        counts.set(r.familyUniqueId, (counts.get(r.familyUniqueId) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([familyUniqueId, count]) => ({ familyUniqueId, count }))
      .sort((a, b) => a.familyUniqueId.localeCompare(b.familyUniqueId));
  }, [enrichedRecords]);

  const filteredRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return enrichedRecords.filter((r) => {
      if (villageFilter !== 'ALL' && (r.village || '').trim() !== villageFilter) return false;
      if (familyFilter !== 'ALL' && (r.familyUniqueId || '') !== familyFilter) return false;
      if (!q) return true;
      return [
        r.farmerName,
        r.uniqueId,
        r.familyUniqueId,
        r.fatherHusbandName,
        r.gender,
        r.category,
        r.khasraNumber,
        r.ownershipType,
        r.landType,
        r.irrigationStatus,
        r.forestRevenueLandType,
        r.village,
        r.gramPanchayat,
        r.projectName,
        r.organizationName,
        ...(r.soilTypes || []),
        ...(r.majorKharifCrops || []),
        ...(r.majorRabiCrops || []),
        ...(r.majorZayadiCrops || []),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [enrichedRecords, tableSearch, villageFilter, familyFilter]);

  const tableTotals = useMemo(
    () => ({
      totalHolding: filteredRecords.reduce((s, r) => s + (r.totalLandHoldingHa || 0), 0),
      cultivable: filteredRecords.reduce((s, r) => s + (r.cultivableAreaHa || 0), 0),
      netSown: filteredRecords.reduce((s, r) => s + (r.netSownAreaHa || 0), 0),
      organic: filteredRecords.reduce((s, r) => s + (r.organicFarmingAreaHa || 0), 0),
      trees: filteredRecords.reduce((s, r) => s + (r.existingTreesCount || 0), 0),
    }),
    [filteredRecords]
  );

  const openDeleteModal = (rec: LandRecord) => {
    setDeleteTarget(rec);
    setDeleteCaptcha(generateDeleteMathCaptcha());
    setDeleteCaptchaInput('');
    setDeleteCaptchaError('');
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    const parsed = Number(deleteCaptchaInput.trim());
    if (!deleteCaptchaInput.trim() || !Number.isFinite(parsed) || parsed !== deleteCaptcha.answer) {
      setDeleteCaptchaError(
        'Incorrect answer. Please solve the math check again to confirm deletion.'
      );
      setDeleteCaptcha(generateDeleteMathCaptcha());
      setDeleteCaptchaInput('');
      return;
    }
    await onDelete(deleteTarget.id);
    setDeleteTarget(null);
  };

  const inputCls =
    'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition';
  const labelCls = 'block text-xs font-semibold text-slate-700 mb-1';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Land Records Detail</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Baseline &amp; Household parcel record linked to Beneficiary Register, Registered Organization, Project &amp; Geographic Hierarchy.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <DropdownManagerButton
            formTitle="Land Records Detail"
            fields={LAND_RECORDS_DROPDOWN_FIELDS}
          />
          {hideEntryForm && onShowEntryForm && (
            <button
              type="button"
              onClick={onShowEntryForm}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Land Record</span>
            </button>
          )}
        </div>
      </div>

      {/* Entry Form */}
      {!hideEntryForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 shadow-xs"
        >
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 rounded-t-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600" />
              <h4 className="text-sm font-bold text-slate-900">
                {editId ? 'Edit Land Record Detail' : 'New Land Record Entry'}
              </h4>
            </div>
            {editId && (
              <button
                type="button"
                onClick={() => resetForm(false)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <div className="p-5 space-y-6">
            {formError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Organization, Project & Geographic Hierarchy + Linked Beneficiary Register Details */}
            <div className="space-y-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900 bg-[#C6D9FC] border border-[#B2CAFA] rounded-lg px-3 py-2">
                1. Registered Organization, Project &amp; Geographic Hierarchy{' '}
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

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-700" />
                    <span className="text-xs font-bold text-emerald-950">
                      Link Beneficiary Register Entry (Family Unique ID, Unique ID, Name, Father / Husband Name, Gender, Category)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-900 mb-1">
                      Family Unique ID (Beneficiary Register · {familyDropdownOptions.length})
                    </label>
                    <select
                      value={familyUniqueId}
                      onChange={(e) => handleFamilySelect(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-mono text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                    >
                      <option value="">
                        -- All Families ({familyDropdownOptions.length}) --
                      </option>
                      {familyDropdownOptions.map((f) => (
                        <option key={f.familyId} value={f.familyId}>
                          {f.familyId}
                          {f.headName ? ` — ${f.headName}` : ''} ({f.count}{' '}
                          {f.count === 1 ? 'member' : 'members'})
                        </option>
                      ))}
                      {familyUniqueId &&
                        !familyDropdownOptions.some(
                          (f) => f.familyId === familyUniqueId.trim().toUpperCase()
                        ) && (
                          <option value={familyUniqueId.trim().toUpperCase()}>
                            {familyUniqueId.trim().toUpperCase()}
                          </option>
                        )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-900 mb-1">
                      Quick Select Beneficiary ({quickSelectBeneficiaries.length})
                    </label>
                    <select
                      value={uniqueId}
                      onChange={(e) => {
                        const chosenId = e.target.value;
                        if (!chosenId) {
                          setUniqueId('');
                          setFarmerName('');
                          setFatherHusbandName('');
                          setGender('');
                          setCategory('');
                          return;
                        }
                        const matched = beneficiaryByUniqueId.get(chosenId.trim().toLowerCase());
                        if (matched) handleBeneficiarySelect(matched);
                      }}
                      className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                    >
                      <option value="">
                        {familyUniqueId
                          ? `-- Select Member of ${familyUniqueId} (${quickSelectBeneficiaries.length}) --`
                          : `-- Quick Select Beneficiary (${quickSelectBeneficiaries.length}) --`}
                      </option>
                      {quickSelectBeneficiaries.map((b) => (
                        <option key={b.id} value={b.uniqueId}>
                          #{b.uniqueId} — {b.name}
                          {b.fatherHusbandName ? ` (S/O, W/O: ${b.fatherHusbandName})` : ''}
                          {b.gender ? ` · ${b.gender}` : ''}
                          {b.category ? ` · ${b.category}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <BeneficiarySearchSelect
                  beneficiaries={beneficiaries}
                  onSelect={handleBeneficiarySelect}
                  selectedUniqueId={uniqueId}
                  selectedName={farmerName}
                  onClear={clearLinkedBeneficiary}
                  geoFilter={projectGeo}
                  label="Search & Link from Beneficiary Register Entries"
                  required={false}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Family Unique ID
                      </label>
                      {linkedFamilyUniqueId && (
                        <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={linkedFamilyUniqueId || familyUniqueId}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        const val = e.target.value.toUpperCase();
                        setFamilyUniqueId(val);
                        const members = beneficiariesByFamilyId.get(val.trim());
                        if (members && members.length === 1) {
                          handleBeneficiarySelect(members[0]);
                        }
                      }}
                      readOnly={Boolean(linkedBeneficiary)}
                      placeholder="Auto-filled Family Unique ID"
                      className={`${inputCls} font-mono font-semibold text-indigo-800 ${
                        linkedBeneficiary ? 'bg-slate-100 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">Unique ID</label>
                      {linkedBeneficiary && (
                        <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={linkedBeneficiary ? linkedBeneficiary.uniqueId : uniqueId}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        const val = e.target.value;
                        setUniqueId(val);
                        const matched = beneficiaryByUniqueId.get(val.trim().toLowerCase());
                        if (matched) {
                          handleBeneficiarySelect(matched);
                        }
                      }}
                      readOnly={Boolean(linkedBeneficiary)}
                      placeholder="Auto-filled Unique ID"
                      className={`${inputCls} font-mono ${
                        linkedBeneficiary ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Beneficiary Name
                      </label>
                      {linkedBeneficiary && (
                        <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={linkedBeneficiary ? linkedBeneficiary.name || '' : farmerName}
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setFarmerName(e.target.value);
                      }}
                      readOnly={Boolean(linkedBeneficiary)}
                      placeholder="Auto-filled from Register"
                      className={`${inputCls} ${
                        linkedBeneficiary ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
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
                      onChange={(e) => {
                        if (linkedBeneficiary) return;
                        setFatherHusbandName(e.target.value);
                      }}
                      readOnly={Boolean(linkedBeneficiary)}
                      placeholder="Auto-filled S/O or W/O"
                      className={`${inputCls} ${
                        linkedBeneficiary ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                  <div>
                    <ManagedDropdown
                      fieldKey="land_gender"
                      label={linkedBeneficiary ? 'Gender (Locked · Register)' : 'Gender'}
                      value={linkedBeneficiary ? linkedGenderValue : gender}
                      onChange={(val) => {
                        if (linkedBeneficiary) return;
                        setGender(val as '' | 'Male' | 'Female' | 'Other');
                      }}
                      defaultOptions={[...GENDER_OPTIONS]}
                      placeholder="-- Select Gender --"
                      disabled={Boolean(linkedBeneficiary)}
                    />
                  </div>
                  <div>
                    <ManagedDropdown
                      fieldKey="beneficiary_category"
                      label={linkedBeneficiary ? 'Category (Locked · Register)' : 'Category'}
                      value={linkedBeneficiary ? linkedCategoryValue : category}
                      onChange={(val) => {
                        if (linkedBeneficiary) return;
                        setCategory(val);
                      }}
                      defaultOptions={[...BENEFICIARY_CATEGORY_OPTIONS]}
                      placeholder="-- Select Category --"
                      disabled={Boolean(linkedBeneficiary)}
                    />
                  </div>
                </div>
                {linkedBeneficiary && (
                  <p className="text-[11px] font-medium text-emerald-800 bg-emerald-100/70 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    Beneficiary details are fetched read-only. To update any detail (Name, Father/Husband Name, Gender, Category, or IDs), edit it only in the Beneficiary Register.
                  </p>
                )}
              </div>
            </div>

            {/* 2. Parcel Classification & Dropdowns */}
            <div className="space-y-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900 bg-[#C6D9FC] border border-[#B2CAFA] rounded-lg px-3 py-2">
                2. Ownership, Parcel Classification &amp; Topography
              </h5>

              {continueAnotherNotice && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-medium">{continueAnotherNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setContinueAnotherNotice(null)}
                    className="p-0.5 rounded hover:bg-emerald-100 text-emerald-700 shrink-0"
                    aria-label="Dismiss notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <ManagedDropdown
                  fieldKey="land_ownership_type"
                  label="Ownership Type"
                  value={ownershipType}
                  onChange={setOwnershipType}
                  defaultOptions={[...OWNERSHIP_TYPE_OPTIONS]}
                  required
                />

                <div>
                  <label className={labelCls}>
                    Khasra / Survey Number <span className="text-rose-600">*</span>
                  </label>
                  <input
                    ref={khasraInputRef}
                    type="text"
                    value={khasraNumber}
                    onChange={(e) => setKhasraNumber(e.target.value)}
                    placeholder="e.g., 142/2, 145"
                    className={inputCls}
                    required
                  />
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-md px-2.5 py-1 mt-1.5 leading-snug">
                    Remark: Fill another form for other Khasra No. for the same beneficiary.
                  </p>
                </div>

                <ManagedDropdown
                  fieldKey="land_type"
                  label="Land Type"
                  value={landType}
                  onChange={handleLandTypeChange}
                  defaultOptions={[...LAND_TYPE_OPTIONS]}
                  required
                />

                <ManagedDropdown
                  fieldKey="land_slope"
                  label="Land Slope / Topography"
                  value={landSlope}
                  onChange={setLandSlope}
                  defaultOptions={[...LAND_SLOPE_OPTIONS]}
                />

                <ManagedDropdown
                  fieldKey="land_forest_revenue_type"
                  label="Forest / Revenue Land Type"
                  value={forestRevenueLandType}
                  onChange={setForestRevenueLandType}
                  defaultOptions={[...FOREST_REVENUE_LAND_OPTIONS]}
                />

                <div>
                  <label className={labelCls}>GPS Coordinates (Latitude / Longitude)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={gpsCoordinates}
                      onChange={(e) => setGpsCoordinates(e.target.value)}
                      placeholder="e.g., 22.598712, 80.371245"
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={handleCaptureGps}
                      title="Capture current GPS coordinates"
                      className="px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 shrink-0 transition"
                    >
                      <Compass className="w-4 h-4" />
                    </button>
                  </div>
                  {gpsNotice && <p className="text-[11px] text-amber-700 mt-1">{gpsNotice}</p>}
                </div>
              </div>

              <MultiSelectDropdown
                fieldKey="land_soil_type"
                label="Soil Type (Multi-Select Dropdown)"
                defaultOptions={SOIL_TYPE_OPTIONS}
                selected={soilTypes}
                onChange={setSoilTypes}
                placeholder="-- Select Soil Type(s) --"
                searchable
              />
            </div>

            {/* 3. Area Breakdown & Seasonal Sown / Fallow Validation */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#C6D9FC] border border-[#B2CAFA] rounded-lg px-3 py-2">
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  3. Land Holding &amp; Seasonal Sown / Fallow Area (ha)
                </h5>
                <span className="text-[11px] font-medium text-emerald-800">
                  Fallow Land auto-fills from Cultivable Area − Season Sown Area
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Total Land Holding (ha) <span className="text-rose-600">*</span>
                    </label>
                    {totalHoldingValidation.hasAnyInput && (
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          totalHoldingValidation.valid ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatAreaFixed(totalHoldingValidation.totalLandHolding)} /{' '}
                        {formatAreaFixed(totalHoldingValidation.expectedTotal)} ha
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={totalLandHoldingHa}
                    onChange={(e) => setTotalLandHoldingHa(e.target.value)}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.totalLandHoldingHa
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : totalHoldingValidation.hasAnyInput
                          ? totalHoldingValidation.valid
                            ? 'border-emerald-400 focus:ring-emerald-500 focus:border-emerald-500'
                            : 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                          : ''
                    }`}
                    required
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Must equal Cultivable Area + Barren / Wasteland / Non-Agri Area (or Net Sown +
                    Horticulture + Fodder + Culturable Wasteland + Barren / Wasteland / Non-Agri
                    Area).
                  </p>
                  {negativeAreaErrors.totalLandHoldingHa && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.totalLandHoldingHa}
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Cultivable Area (ha) <span className="text-rose-600">*</span>
                    </label>
                    {cultivableValidation.hasInput && (
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          cultivableValidation.valid ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatAreaFixed(cultivableValidation.cultivable)} /{' '}
                        {formatAreaFixed(cultivableValidation.total)} ha
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={cultivableAreaHa}
                    onChange={(e) => handleCultivableChange(e.target.value)}
                    onBlur={(e) => {
                      if (e.target.value.trim() === '') handleCultivableChange('0.00');
                    }}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.cultivableAreaHa || !cultivableValidation.valid
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : ''
                    }`}
                    required
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Must be ≤ Total Land Holding (ha)
                  </p>
                  {(negativeAreaErrors.cultivableAreaHa || !cultivableValidation.valid) && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.cultivableAreaHa || cultivableValidation.error}
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Net Sown Area (ha)
                    </label>
                    {netSownValidation.hasInput && (
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          netSownValidation.valid ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatAreaFixed(netSownValidation.netSown)} /{' '}
                        {formatAreaFixed(netSownValidation.cultivable)} ha
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={hasNumericInput(cultivableAreaHa) ? parseAreaValue(cultivableAreaHa) : undefined}
                    step="0.0001"
                    value={netSownAreaHa}
                    onChange={(e) => setNetSownAreaHa(e.target.value)}
                    onBlur={(e) => {
                      if (e.target.value.trim() === '') setNetSownAreaHa('0.00');
                    }}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.netSownAreaHa ||
                      (totalHoldingValidation.hasAnyInput && !totalHoldingValidation.valid)
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : netSownValidation.hasInput
                          ? netSownValidation.valid
                            ? 'border-emerald-400 focus:ring-emerald-500 focus:border-emerald-500'
                            : 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                          : ''
                    }`}
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Must be ≤ Cultivable Area (ha)
                  </p>
                  {(negativeAreaErrors.netSownAreaHa || !netSownValidation.valid) && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.netSownAreaHa || netSownValidation.error}
                    </p>
                  )}
                </div>
              </div>

              {totalHoldingValidation.hasAnyInput && !totalHoldingValidation.valid && totalHoldingValidation.error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>{totalHoldingValidation.error}</span>
                </div>
              )}

              {totalHoldingValidation.doubleCountWarning && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>{totalHoldingValidation.doubleCountWarning}</span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Kharif */}
                <div
                  className={`rounded-xl border p-3.5 space-y-3 ${
                    seasonalValidation.kharifError || negativeAreaErrors.kharifSownAreaHa
                      ? 'bg-rose-50/70 border-rose-300'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Kharif Season</span>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        seasonalValidation.kharifError ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatAreaFixed(seasonalValidation.kharifSown)} /{' '}
                      {formatAreaFixed(seasonalValidation.cultivableArea)} ha
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className={labelCls}>Kharif Sown Area (ha)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.0001"
                        value={kharifSownAreaHa}
                        onChange={(e) => handleSeasonSownChange('kharif', e.target.value)}
                        onBlur={(e) => {
                          if (e.target.value.trim() === '') handleSeasonSownChange('kharif', '0.00');
                        }}
                        placeholder="0.00"
                        className={`${inputCls} ${
                          seasonalValidation.kharifError || negativeAreaErrors.kharifSownAreaHa
                            ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                            : ''
                        }`}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>
                        Kharif Fallow Land (ha){' '}
                        <span className="text-[10px] font-medium text-emerald-700">(Auto)</span>
                      </label>
                      <input
                        type="number"
                        value={kharifFallowLandHa}
                        readOnly
                        tabIndex={-1}
                        placeholder="0.00"
                        className={`${inputCls} bg-slate-100 text-slate-700 cursor-not-allowed`}
                      />
                    </div>
                  </div>
                  {(negativeAreaErrors.kharifSownAreaHa || seasonalValidation.kharifError) && (
                    <p className="text-[11px] font-semibold text-rose-700">
                      {negativeAreaErrors.kharifSownAreaHa || seasonalValidation.kharifError}
                    </p>
                  )}
                </div>

                {/* Rabi */}
                <div
                  className={`rounded-xl border p-3.5 space-y-3 ${
                    seasonalValidation.rabiError || negativeAreaErrors.rabiSownAreaHa
                      ? 'bg-rose-50/70 border-rose-300'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Rabi Season</span>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        seasonalValidation.rabiError ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatAreaFixed(seasonalValidation.rabiSown)} /{' '}
                      {formatAreaFixed(seasonalValidation.cultivableArea)} ha
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className={labelCls}>Rabi Sown Area (ha)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.0001"
                        value={rabiSownAreaHa}
                        onChange={(e) => handleSeasonSownChange('rabi', e.target.value)}
                        onBlur={(e) => {
                          if (e.target.value.trim() === '') handleSeasonSownChange('rabi', '0.00');
                        }}
                        placeholder="0.00"
                        className={`${inputCls} ${
                          seasonalValidation.rabiError || negativeAreaErrors.rabiSownAreaHa
                            ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                            : ''
                        }`}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>
                        Rabi Fallow Land (ha){' '}
                        <span className="text-[10px] font-medium text-emerald-700">(Auto)</span>
                      </label>
                      <input
                        type="number"
                        value={rabiFallowLandHa}
                        readOnly
                        tabIndex={-1}
                        placeholder="0.00"
                        className={`${inputCls} bg-slate-100 text-slate-700 cursor-not-allowed`}
                      />
                    </div>
                  </div>
                  {(negativeAreaErrors.rabiSownAreaHa || seasonalValidation.rabiError) && (
                    <p className="text-[11px] font-semibold text-rose-700">
                      {negativeAreaErrors.rabiSownAreaHa || seasonalValidation.rabiError}
                    </p>
                  )}
                </div>

                {/* Zayad */}
                <div
                  className={`rounded-xl border p-3.5 space-y-3 ${
                    seasonalValidation.zayadError || negativeAreaErrors.zayadSownAreaHa
                      ? 'bg-rose-50/70 border-rose-300'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Zayad Season</span>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        seasonalValidation.zayadError ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatAreaFixed(seasonalValidation.zayadSown)} /{' '}
                      {formatAreaFixed(seasonalValidation.cultivableArea)} ha
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className={labelCls}>Zayad Sown Area (ha)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.0001"
                        value={zayadSownAreaHa}
                        onChange={(e) => handleSeasonSownChange('zayad', e.target.value)}
                        onBlur={(e) => {
                          if (e.target.value.trim() === '') handleSeasonSownChange('zayad', '0.00');
                        }}
                        placeholder="0.00"
                        className={`${inputCls} ${
                          seasonalValidation.zayadError || negativeAreaErrors.zayadSownAreaHa
                            ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                            : ''
                        }`}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>
                        Zayad Fallow Land (ha){' '}
                        <span className="text-[10px] font-medium text-emerald-700">(Auto)</span>
                      </label>
                      <input
                        type="number"
                        value={zayadFallowLandHa}
                        readOnly
                        tabIndex={-1}
                        placeholder="0.00"
                        className={`${inputCls} bg-slate-100 text-slate-700 cursor-not-allowed`}
                      />
                    </div>
                  </div>
                  {(negativeAreaErrors.zayadSownAreaHa || seasonalValidation.zayadError) && (
                    <p className="text-[11px] font-semibold text-rose-700">
                      {negativeAreaErrors.zayadSownAreaHa || seasonalValidation.zayadError}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Horticulture / Plantation Area (ha)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={horticulturePlantationAreaHa}
                    onChange={(e) => setHorticulturePlantationAreaHa(e.target.value)}
                    onBlur={(e) => {
                      if (e.target.value.trim() === '') setHorticulturePlantationAreaHa('0.00');
                    }}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.horticulturePlantationAreaHa ||
                      (totalHoldingValidation.hasAnyInput && !totalHoldingValidation.valid)
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : ''
                    }`}
                  />
                  {negativeAreaErrors.horticulturePlantationAreaHa && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.horticulturePlantationAreaHa}
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Fodder / Pasture Area (ha)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={fodderPastureAreaHa}
                    onChange={(e) => setFodderPastureAreaHa(e.target.value)}
                    onBlur={(e) => {
                      if (e.target.value.trim() === '') setFodderPastureAreaHa('0.00');
                    }}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.fodderPastureAreaHa ||
                      (totalHoldingValidation.hasAnyInput && !totalHoldingValidation.valid)
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : ''
                    }`}
                  />
                  {negativeAreaErrors.fodderPastureAreaHa && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.fodderPastureAreaHa}
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelCls}>
                    Barren Land / Wasteland / Non-Agricultural Area (ha)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={barrenWastelandNonAgriAreaHa}
                    onChange={(e) => {
                      const next = e.target.value;
                      setBarrenWastelandNonAgriAreaHa(next);
                      if (parseAreaValue(next) <= 0) {
                        setBushesScrubLandAreaHa('0.00');
                        setStonyLandAreaHa('0.00');
                      }
                    }}
                    onBlur={(e) => {
                      if (e.target.value.trim() === '') {
                        setBarrenWastelandNonAgriAreaHa('0.00');
                        setBushesScrubLandAreaHa('0.00');
                        setStonyLandAreaHa('0.00');
                      }
                    }}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.barrenWastelandNonAgriAreaHa ||
                      (totalHoldingValidation.hasAnyInput && !totalHoldingValidation.valid)
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : ''
                    }`}
                  />
                  {negativeAreaErrors.barrenWastelandNonAgriAreaHa && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.barrenWastelandNonAgriAreaHa}
                    </p>
                  )}
                </div>
                {parseAreaValue(barrenWastelandNonAgriAreaHa) > 0 && (
                  <div
                    className={`col-span-full rounded-lg border p-3 ${
                      !barrenBreakdownValidation.valid ||
                      negativeAreaErrors.bushesScrubLandAreaHa ||
                      negativeAreaErrors.stonyLandAreaHa
                        ? 'border-rose-300 bg-rose-50/60'
                        : 'border-amber-200 bg-amber-50/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span
                        className={`text-[11px] font-bold ${
                          !barrenBreakdownValidation.valid ? 'text-rose-900' : 'text-amber-900'
                        }`}
                      >
                        Barren Land / Wasteland Breakdown (ha)
                      </span>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          !barrenBreakdownValidation.valid ? 'text-rose-700' : 'text-amber-800'
                        }`}
                      >
                        Subtotal: {formatAreaFixed(barrenBreakdownValidation.subtotal)} /{' '}
                        {formatAreaFixed(barrenBreakdownValidation.barren)} ha
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelCls}>a. Bushes / Scrub Land (ha)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.0001"
                          value={bushesScrubLandAreaHa}
                          onChange={(e) => setBushesScrubLandAreaHa(e.target.value)}
                          onBlur={(e) => {
                            if (e.target.value.trim() === '') setBushesScrubLandAreaHa('0.00');
                          }}
                          placeholder="0.00"
                          className={`${inputCls} ${
                            negativeAreaErrors.bushesScrubLandAreaHa ||
                            !barrenBreakdownValidation.valid
                              ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                              : ''
                          }`}
                        />
                        {negativeAreaErrors.bushesScrubLandAreaHa && (
                          <p className="text-[11px] font-semibold text-rose-700 mt-1">
                            {negativeAreaErrors.bushesScrubLandAreaHa}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className={labelCls}>b. Stony Land (ha)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.0001"
                          value={stonyLandAreaHa}
                          onChange={(e) => setStonyLandAreaHa(e.target.value)}
                          onBlur={(e) => {
                            if (e.target.value.trim() === '') setStonyLandAreaHa('0.00');
                          }}
                          placeholder="0.00"
                          className={`${inputCls} ${
                            negativeAreaErrors.stonyLandAreaHa || !barrenBreakdownValidation.valid
                              ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                              : ''
                          }`}
                        />
                        {negativeAreaErrors.stonyLandAreaHa && (
                          <p className="text-[11px] font-semibold text-rose-700 mt-1">
                            {negativeAreaErrors.stonyLandAreaHa}
                          </p>
                        )}
                      </div>
                    </div>
                    {!barrenBreakdownValidation.valid && barrenBreakdownValidation.error && (
                      <p className="text-[11px] font-semibold text-rose-700 mt-2 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{barrenBreakdownValidation.error}</span>
                      </p>
                    )}
                    <p className="text-[11px] text-amber-800/90 mt-1.5">
                      Must be ≤ Barren Land / Wasteland / Non-Agricultural Area (remaining area can
                      cover non-agricultural uses like house, farm road, or pond).
                    </p>
                  </div>
                )}
                <div>
                  <label className={labelCls}>Cultivable / Culturable Wasteland (ha)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={cultivableWastelandAreaHa}
                    onChange={(e) => setCultivableWastelandAreaHa(e.target.value)}
                    onBlur={(e) => {
                      if (e.target.value.trim() === '') setCultivableWastelandAreaHa('0.00');
                    }}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.cultivableWastelandAreaHa ||
                      (totalHoldingValidation.hasAnyInput && !totalHoldingValidation.valid)
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : ''
                    }`}
                  />
                  {negativeAreaErrors.cultivableWastelandAreaHa && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.cultivableWastelandAreaHa}
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Organic / Natural Farming Area (ha)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={organicFarmingAreaHa}
                    onChange={(e) => setOrganicFarmingAreaHa(e.target.value)}
                    onBlur={(e) => {
                      if (e.target.value.trim() === '') setOrganicFarmingAreaHa('0.00');
                    }}
                    placeholder="0.00"
                    className={`${inputCls} ${
                      negativeAreaErrors.organicFarmingAreaHa || !organicValidation.valid
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : ''
                    }`}
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Must be ≤ Cultivable Area (ha)
                  </p>
                  {(negativeAreaErrors.organicFarmingAreaHa || !organicValidation.valid) && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {negativeAreaErrors.organicFarmingAreaHa || organicValidation.error}
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Number of Existing Fruit / Timber Trees</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={existingTreesCount}
                    onChange={(e) => setExistingTreesCount(e.target.value)}
                    onBlur={(e) => {
                      const raw = e.target.value.trim();
                      if (raw === '') setExistingTreesCount('0');
                    }}
                    placeholder="0"
                    className={`${inputCls} ${
                      !treesValidation.valid
                        ? 'border-rose-400 focus:ring-rose-500 focus:border-rose-500'
                        : ''
                    }`}
                  />
                  {!treesValidation.valid && treesValidation.error && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {treesValidation.error}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 4. Irrigation Details */}
            <div className="space-y-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900 bg-[#C6D9FC] border border-[#B2CAFA] rounded-lg px-3 py-2 flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-sky-700" />
                <span>4. Irrigation Source, Status &amp; Irrigation Method</span>
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <ManagedDropdown
                    fieldKey="land_irrigation_status"
                    label="Irrigation Status"
                    value={effectiveIrrigationStatus}
                    onChange={(nextStatus) => {
                      if (isLandTypeUnirrigated) {
                        applyIrrigationStatus('Unirrigated');
                        return;
                      }
                      if (
                        isLandTypeIrrigated &&
                        nextStatus.trim().toLowerCase() === 'unirrigated'
                      ) {
                        return;
                      }
                      applyIrrigationStatus(nextStatus);
                    }}
                    defaultOptions={[...IRRIGATION_STATUS_OPTIONS]}
                    disabled={isLandTypeUnirrigated}
                    isOptionDisabled={(opt) =>
                      isLandTypeIrrigated &&
                      opt.trim().toLowerCase() === 'unirrigated'
                    }
                  />
                  {isLandTypeUnirrigated && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Auto-set to Unirrigated because Land Type is Unirrigated.
                    </p>
                  )}
                  {isLandTypeIrrigated && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Unirrigated option is disabled for Irrigated Land Type.
                    </p>
                  )}
                </div>

                <div>
                  <MultiSelectDropdown
                    fieldKey="land_irrigation_source"
                    label="Irrigation Source (Multi-Select Dropdown)"
                    defaultOptions={IRRIGATION_SOURCE_OPTIONS}
                    selected={effectiveIrrigationSources}
                    onChange={(next) => {
                      if (isIrrigationStatusUnirrigated) return;
                      const filtered = isIrrigationStatusFullyOrPartially
                        ? next.filter((item) => item.trim().toLowerCase() !== 'rainfed')
                        : next;
                      setIrrigationSources(filtered);
                      setIrrigationSourceAreas((prev) => syncAreaMap(prev, filtered));
                    }}
                    placeholder="-- Select Irrigation Source(s) --"
                    disabled={isIrrigationStatusUnirrigated}
                    isOptionDisabled={(opt) =>
                      isIrrigationStatusFullyOrPartially &&
                      opt.trim().toLowerCase() === 'rainfed'
                    }
                  />
                  {isIrrigationStatusUnirrigated && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Auto-set to Rainfed because Irrigation Status is Unirrigated.
                    </p>
                  )}
                  {isIrrigationStatusFullyOrPartially && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Rainfed option is blocked for {effectiveIrrigationStatus}.
                    </p>
                  )}
                </div>

                <div>
                  <MultiSelectDropdown
                    fieldKey="land_micro_irrigation"
                    label="Irrigation Method (Multi-Select)"
                    defaultOptions={MICRO_IRRIGATION_OPTIONS}
                    selected={effectiveIrrigationMethods}
                    onChange={(next) => {
                      if (isIrrigationStatusUnirrigated) return;
                      const filtered = isIrrigationStatusFullyOrPartially
                        ? next.filter((item) => item.trim().toLowerCase() !== 'none')
                        : next;
                      setMicroIrrigationSystems(filtered);
                      setIrrigationMethodAreas((prev) =>
                        syncAreaMap(prev, filtered, ['None'])
                      );
                    }}
                    placeholder="-- Select Irrigation Method --"
                    exclusiveOption="None"
                    disabled={isIrrigationStatusUnirrigated}
                    isOptionDisabled={(opt) =>
                      isIrrigationStatusFullyOrPartially &&
                      opt.trim().toLowerCase() === 'none'
                    }
                  />
                  {isIrrigationStatusUnirrigated && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Auto-set to None because Irrigation Status is Unirrigated.
                    </p>
                  )}
                  {isIrrigationStatusFullyOrPartially && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      None option is blocked for {effectiveIrrigationStatus}.
                    </p>
                  )}
                </div>
              </div>

              {(effectiveIrrigationSources.length > 0 ||
                effectiveIrrigationMethods.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                  {effectiveIrrigationSources.length > 0 && (
                    <div
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        sourceAreaValidation.valid
                          ? 'bg-slate-50/70 border-slate-200'
                          : 'bg-rose-50/60 border-rose-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                        <span className="text-xs font-bold text-slate-800">
                          Irrigation Source Area (ha)
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            sourceAreaValidation.valid
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {formatAreaValue(sourceAreaValidation.totalArea)} /{' '}
                          {formatAreaValue(sourceAreaValidation.netSownArea)} ha
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {effectiveIrrigationSources.map((source) => (
                          <div key={source}>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate" title={source}>
                              {source} (ha)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.0001"
                              value={irrigationSourceAreas[source] ?? '0.00'}
                              onChange={(e) =>
                                setIrrigationSourceAreas((prev) => ({
                                  ...prev,
                                  [source]: e.target.value,
                                }))
                              }
                              onBlur={(e) => {
                                if (e.target.value.trim() === '') {
                                  setIrrigationSourceAreas((prev) => ({
                                    ...prev,
                                    [source]: '0.00',
                                  }));
                                }
                              }}
                              placeholder="0.00"
                              className={inputCls}
                            />
                          </div>
                        ))}
                      </div>
                      {!sourceAreaValidation.valid && sourceAreaValidation.error && (
                        <p className="text-[11px] font-medium text-rose-700 flex items-start gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{sourceAreaValidation.error}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {effectiveIrrigationMethods.length > 0 && (
                    <div
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        methodAreaValidation.valid
                          ? 'bg-slate-50/70 border-slate-200'
                          : 'bg-rose-50/60 border-rose-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                        <span className="text-xs font-bold text-slate-800">
                          Irrigation Method Area (ha)
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            methodAreaValidation.valid
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {formatAreaValue(methodAreaValidation.totalArea)} /{' '}
                          {formatAreaValue(methodAreaValidation.netSownArea)} ha
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {effectiveIrrigationMethods.map((method) => {
                          const isNoneMethod = method.trim().toLowerCase() === 'none';
                          return (
                            <div key={method}>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate" title={method}>
                                {method} (ha)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.0001"
                                disabled={isNoneMethod}
                                value={
                                  isNoneMethod
                                    ? '0.00'
                                    : irrigationMethodAreas[method] ?? '0.00'
                                }
                                onChange={(e) => {
                                  if (isNoneMethod) return;
                                  setIrrigationMethodAreas((prev) => ({
                                    ...prev,
                                    [method]: e.target.value,
                                  }));
                                }}
                                onBlur={(e) => {
                                  if (isNoneMethod) return;
                                  if (e.target.value.trim() === '') {
                                    setIrrigationMethodAreas((prev) => ({
                                      ...prev,
                                      [method]: '0.00',
                                    }));
                                  }
                                }}
                                placeholder="0.00"
                                className={
                                  isNoneMethod
                                    ? `${inputCls} bg-slate-100 text-slate-500 cursor-not-allowed`
                                    : inputCls
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                      {!methodAreaValidation.valid && methodAreaValidation.error && (
                        <p className="text-[11px] font-medium text-rose-700 flex items-start gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{methodAreaValidation.error}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 5. Seasonal Major Crops */}
            <div className="space-y-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900 bg-[#C6D9FC] border border-[#B2CAFA] rounded-lg px-3 py-2 flex items-center gap-1.5">
                <Sprout className="w-3.5 h-3.5 text-emerald-700" />
                <span>5. Major Crops Grown Across Seasons (Multi-Select Dropdowns)</span>
              </h5>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <MultiSelectDropdown
                  fieldKey="land_kharif_crops"
                  label="Major Kharif Crops"
                  defaultOptions={KHARIF_CROP_OPTIONS}
                  selected={majorKharifCrops}
                  onChange={setMajorKharifCrops}
                  placeholder="-- Select Kharif Crop(s) --"
                  searchable
                />
                <MultiSelectDropdown
                  fieldKey="land_rabi_crops"
                  label="Major Rabi Crops"
                  defaultOptions={RABI_CROP_OPTIONS}
                  selected={majorRabiCrops}
                  onChange={setMajorRabiCrops}
                  placeholder="-- Select Rabi Crop(s) --"
                  searchable
                />
                <MultiSelectDropdown
                  fieldKey="land_zayadi_crops"
                  label="Major Zayadi Crops"
                  defaultOptions={ZAYADI_CROP_OPTIONS}
                  selected={majorZayadiCrops}
                  onChange={setMajorZayadiCrops}
                  placeholder="-- Select Zayadi Crop(s) --"
                  searchable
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
                disabled={saving || hasSection3Errors}
                onClick={() => {
                  saveAndFillAnotherRef.current = false;
                }}
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {saving && savingAction === 'save'
                    ? 'Saving...'
                    : editId
                      ? 'Update Land Record'
                      : 'Save Land Record'}
                </span>
              </button>
              <button
                type="submit"
                disabled={saving || hasSection3Errors}
                onClick={() => {
                  saveAndFillAnotherRef.current = true;
                }}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition"
                title="Save this Khasra record and immediately open a new form with the same farmer pre-filled"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {saving && savingAction === 'saveAndAnother'
                    ? 'Saving...'
                    : 'Save & Fill Another Form'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Summary & Saved Records Table */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Saved Land Records ({filteredRecords.length})
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Total Holding: {tableTotals.totalHolding.toFixed(2)} ha · Cultivable:{' '}
                {tableTotals.cultivable.toFixed(2)} ha · Net Sown: {tableTotals.netSown.toFixed(2)}{' '}
                ha · Organic: {tableTotals.organic.toFixed(2)} ha · Trees: {tableTotals.trees}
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
                    placeholder="Search khasra, beneficiary, ID..."
                    className="pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 w-56 focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5">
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
                {familyOptions.length > 0 && (
                  <select
                    value={familyFilter}
                    onChange={(e) => setFamilyFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none max-w-[200px]"
                    title="Filter by Family Unique ID"
                  >
                    <option value="ALL">All Families ({familyOptions.length})</option>
                    {familyOptions.map((f) => (
                      <option key={f.familyUniqueId} value={f.familyUniqueId}>
                        {f.familyUniqueId} ({f.count})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  onExportCSV(
                    filteredRecords.map((r) => ({
                      'Khasra / Survey No.': r.khasraNumber || '',
                      'Family Unique ID': r.familyUniqueId || '',
                      'Unique ID': r.uniqueId || '',
                      'Beneficiary Name': r.farmerName || '',
                      'Father / Husband Name': r.fatherHusbandName || '',
                      Gender: r.gender || '',
                      Category: r.category || '',
                      Organization: r.organizationName || '',
                      Project: r.projectName || '',
                      State: r.stateName || '',
                      District: r.districtName || '',
                      Block: r.blockName || '',
                      Cluster: r.cluster || r.clusterName || '',
                      'Gram Panchayat': r.gramPanchayat || '',
                      Village: r.village || '',
                      'Ownership Type': r.ownershipType || '',
                      'Land Type': r.landType || '',
                      'Total Land Holding (ha)': r.totalLandHoldingHa ?? '',
                      'Cultivable Area (ha)': r.cultivableAreaHa ?? '',
                      'Net Sown Area (ha)': r.netSownAreaHa ?? '',
                      'Horticulture / Plantation Area (ha)': r.horticulturePlantationAreaHa ?? '',
                      'Fodder / Pasture Area (ha)': r.fodderPastureAreaHa ?? '',
                      'Barren Land / Wasteland / Non-Agricultural Area (ha)':
                        r.barrenWastelandNonAgriAreaHa ?? '',
                      'a. Bushes / Scrub Land (ha)': r.bushesScrubLandAreaHa ?? '',
                      'b. Stony Land (ha)': r.stonyLandAreaHa ?? '',
                      'Cultivable / Culturable Wasteland (ha)': r.cultivableWastelandAreaHa ?? '',
                      'Irrigation Status': r.irrigationStatus || '',
                      'Irrigation Sources': (r.irrigationSources || []).join('; '),
                      'Irrigation Source Area (ha)': formatAreaBreakdownCsv(r.irrigationSourceAreas),
                      'Soil Types': (r.soilTypes || []).join('; '),
                      'Major Kharif Crops': (r.majorKharifCrops || []).join('; '),
                      'Major Rabi Crops': (r.majorRabiCrops || []).join('; '),
                      'Major Zayadi Crops': (r.majorZayadiCrops || []).join('; '),
                      'Irrigation Method': (r.microIrrigationSystems || []).join('; '),
                      'Irrigation Method Area (ha)': formatAreaBreakdownCsv(r.irrigationMethodAreas),
                      'Existing Trees Count': r.existingTreesCount ?? '',
                      'Entry Date': r.entryDate || '',
                    })),
                    'Land_Records_Detail'
                  )
                }
                disabled={filteredRecords.length === 0}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#B8CDFA] text-slate-900 border-b border-slate-300">
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Khasra / Survey No.</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">
                    Beneficiary Details (ID, S/O W/O, Gender, Category)
                  </th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Org / Project / Village</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Ownership &amp; Type</th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">Holding (ha)</th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">Cultivable (ha)</th>
                  <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">Net Sown (ha)</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Irrigation</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Major Crops</th>
                  <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => {
                  const canEditRow = canEditRecordForProfile(profile, rec, 'landRecords');
                  const cropPreview = [
                    ...(rec.majorKharifCrops || []),
                    ...(rec.majorRabiCrops || []),
                    ...(rec.majorZayadiCrops || []),
                  ];
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                        <div>{rec.khasraNumber || '—'}</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          {rec.forestRevenueLandType}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[215px]">
                        <div className="font-semibold text-slate-800">
                          {rec.farmerName || '—'}
                          {rec.uniqueId && (
                            <span className="ml-1.5 text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                              #{rec.uniqueId}
                            </span>
                          )}
                        </div>
                        {rec.familyUniqueId && (
                          <div className="mt-0.5">
                            <span className="inline-block text-[10px] font-mono font-semibold bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.5 rounded">
                              Fam: {rec.familyUniqueId}
                            </span>
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {[
                            rec.fatherHusbandName ? `S/O W/O: ${rec.fatherHusbandName}` : '',
                            rec.gender || '',
                            rec.category || '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800">{rec.village}</div>
                        <div className="text-[10px] text-slate-500">
                          {[rec.projectName, rec.blockName, rec.districtName]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-medium text-slate-800">{rec.ownershipType}</div>
                        <div className="text-[10px] text-slate-500">
                          {rec.landType} · {rec.landSlope}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {(rec.totalLandHoldingHa || 0).toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {(rec.cultivableAreaHa || 0).toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {(rec.netSownAreaHa || 0).toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-800">{rec.irrigationStatus}</div>
                        <div className="text-[10px] text-slate-500 max-w-[160px] truncate">
                          {(rec.irrigationSources || []).join(', ') || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 max-w-[180px]">
                        <div className="truncate text-slate-700" title={cropPreview.join(', ')}>
                          {cropPreview.length > 0 ? cropPreview.join(', ') : '—'}
                        </div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                          <Trees className="w-3 h-3 text-emerald-600" />
                          <span>{rec.existingTreesCount || 0} trees</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewRecord(rec)}
                            title="View Details"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => populateForEdit(rec)}
                              title="Edit Record"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {permissions?.canDeleteRecords && canEditRow && (
                            <button
                              type="button"
                              onClick={() => openDeleteModal(rec)}
                              title="Delete Record (Arithmetic CAPTCHA Protected)"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                      No land records saved yet matching the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      <RecordDetailModal
        isOpen={Boolean(viewRecord)}
        title={`Land Record — Khasra ${viewRecord?.khasraNumber || '—'}`}
        subtitle={
          viewRecord
            ? [viewRecord.farmerName, viewRecord.village, viewRecord.projectName]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        record={
          viewRecord
            ? {
                ...viewRecord,
                soilTypes: (viewRecord.soilTypes || []).join(', ') || '—',
                irrigationSources: (viewRecord.irrigationSources || []).join(', ') || '—',
                majorKharifCrops: (viewRecord.majorKharifCrops || []).join(', ') || '—',
                majorRabiCrops: (viewRecord.majorRabiCrops || []).join(', ') || '—',
                majorZayadiCrops: (viewRecord.majorZayadiCrops || []).join(', ') || '—',
                microIrrigationSystems:
                  (viewRecord.microIrrigationSystems || []).join(', ') || '—',
              }
            : null
        }
        onClose={() => setViewRecord(null)}
        canEdit={Boolean(viewRecord && canEditRecordForProfile(profile, viewRecord, 'landRecords'))}
        onEdit={() => {
          if (viewRecord) populateForEdit(viewRecord);
        }}
      />

      {/* Delete Math Captcha Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <Trash2 className="w-4 h-4" />
                <span>Confirm Delete Land Record</span>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-rose-500 hover:text-rose-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4">
              <p className="text-xs text-slate-600">
                To prevent accidental deletion of Khasra{' '}
                <strong>{deleteTarget.khasraNumber || deleteTarget.id}</strong> ({deleteTarget.village}),
                please solve the math check below:
              </p>
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between">
                <span className="text-sm font-mono font-bold text-slate-900">
                  {deleteCaptcha.expression} = ?
                </span>
                <input
                  type="number"
                  value={deleteCaptchaInput}
                  onChange={(e) => setDeleteCaptchaInput(e.target.value)}
                  placeholder="Answer"
                  className="w-28 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-rose-500"
                  autoFocus
                />
              </div>
              {deleteCaptchaError && (
                <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{deleteCaptchaError}</span>
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Delete Permanently</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
