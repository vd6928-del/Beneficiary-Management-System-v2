/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import { NP_TEXT, translateNetPlanOption, useNetPlanLang } from '../lib/netPlanI18n';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';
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
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Eye,
  FileText,
  Languages,
  Layers,
  Lock,
  Map as MapIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Table2,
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

const KHARIF_CROP_OPTIONS = [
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
];

const RABI_CROP_OPTIONS = [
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
];

const ZAID_CROP_OPTIONS = [
  'Summer Maize',
  'Summer Paddy',
  'Maize Fodder',
  'Pearl Millet (Bajra)',
  'Summer Moong (Green Gram)',
  'Summer Urad (Black Gram)',
  'Cowpea (Lobia/Barbati)',
  'Summer Groundnut',
  'Summer Sesame (Til)',
  'Sunflower (Surajmukhi)',
  'Vegetables',
  'Fallow',
  'Other',
];

const ANNUAL_CROP_OPTIONS = [
  'Cotton',
  'Castor',
  'Napier',
  'Hybrid Fodder',
  'Multi-pick / Extended Vegetables',
  'Pigeon Pea / Arhar',
  'Turmeric',
  'Ginger',
  'Potato/Onion Seed Plots',
];

const getCropFieldKeyForSeason = (season: string): string => {
  const s = String(season || '').trim().toLowerCase();
  if (s.includes('खरीफ') || s.includes('kharif')) return 'netplan_crop_kharif';
  if (s.includes('रबी') || s.includes('rabi')) return 'netplan_crop_rabi';
  if (s.includes('जायद') || s.includes('zaid') || s.includes('zayad')) return 'netplan_crop_zaid';
  if (s.includes('वार्षिक') || s.includes('annual')) return 'netplan_crop_annual';
  return '';
};

const getCropOptionsForSeason = (season: string): string[] => {
  const s = String(season || '').trim().toLowerCase();
  if (!s) return [];
  if (s.includes('खरीफ') || s.includes('kharif')) return KHARIF_CROP_OPTIONS;
  if (s.includes('रबी') || s.includes('rabi')) return RABI_CROP_OPTIONS;
  if (s.includes('जायद') || s.includes('zaid') || s.includes('zayad')) return ZAID_CROP_OPTIONS;
  if (s.includes('वार्षिक') || s.includes('annual')) return ANNUAL_CROP_OPTIONS;
  return [];
};

const SEASON_BUCKET_ORDER: Record<string, number> = {
  kharif: 1,
  rabi: 2,
  zaid: 3,
  annual: 4,
  __unspecified__: 99,
};

const normalizeSeasonBucket = (season: string): { key: string; rawLabel: string } => {
  const trimmed = String(season || '').trim();
  const s = trimmed.toLowerCase();
  if (!s) return { key: '__unspecified__', rawLabel: '' };
  if (s.includes('खरीफ') || s.includes('kharif')) return { key: 'kharif', rawLabel: 'खरीफ' };
  if (s.includes('रबी') || s.includes('rabi')) return { key: 'rabi', rawLabel: 'रबी' };
  if (s.includes('जायद') || s.includes('zaid') || s.includes('zayad')) return { key: 'zaid', rawLabel: 'जायद' };
  if (s.includes('वार्षिक') || s.includes('annual')) return { key: 'annual', rawLabel: 'वार्षिक' };
  return { key: s, rawLabel: trimmed };
};

const parseCropTypes = (raw?: string): string[] =>
  String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const serializeCropTypes = (items: string[]): string => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join(', ');
};

interface CropTypeMultiSelectProps {
  season: string;
  value: string;
  disabled?: boolean;
  placeholder: string;
  disabledPlaceholder: string;
  onChange: (nextSerialized: string) => void;
}

function CropTypeMultiSelect({
  season,
  value,
  disabled = false,
  placeholder,
  disabledPlaceholder,
  onChange,
}: CropTypeMultiSelectProps) {
  const { getOptions, canManageDropdowns, addDropdownOption } = usePortalConfig();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [newOptText, setNewOptText] = useState('');
  const [savingOpt, setSavingOpt] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const fieldKey = getCropFieldKeyForSeason(season);
  const defaultOptions = useMemo(() => getCropOptionsForSeason(season), [season]);
  const selected = useMemo(() => parseCropTypes(value), [value]);

  const allOptions = useMemo(() => {
    const base = fieldKey ? getOptions(fieldKey, defaultOptions) : defaultOptions;
    const extras = selected.filter(
      (s) => !base.some((b) => b.toLowerCase() === s.toLowerCase())
    );
    return [...extras, ...base];
  }, [getOptions, fieldKey, defaultOptions, selected]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(250, rect.width);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 320 && rect.top > spaceBelow;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width: menuWidth,
      openUp,
    });
  };

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  const toggleItem = (opt: string) => {
    const exists = selected.some((item) => item.toLowerCase() === opt.toLowerCase());
    const next = exists
      ? selected.filter((item) => item.toLowerCase() !== opt.toLowerCase())
      : [...selected, opt];
    onChange(serializeCropTypes(next));
  };

  const handleAddOption = async () => {
    const clean = newOptText.replace(/,/g, ' ').trim();
    if (!clean || savingOpt) return;
    setSavingOpt(true);
    try {
      if (canManageDropdowns && fieldKey) {
        await addDropdownOption(fieldKey, clean);
      }
      if (!selected.some((s) => s.toLowerCase() === clean.toLowerCase())) {
        onChange(serializeCropTypes([...selected, clean]));
      }
      setNewOptText('');
    } finally {
      setSavingOpt(false);
    }
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => !prev);
          }
        }}
        className={`w-full min-h-[30px] px-2 py-1 rounded border text-left text-xs flex items-center justify-between gap-1.5 transition ${
          disabled
            ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
            : open
              ? 'border-emerald-500 bg-white ring-1 ring-emerald-500'
              : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <div className="flex flex-wrap gap-1 min-w-0 flex-1">
          {disabled ? (
            <span className="truncate">{disabledPlaceholder}</span>
          ) : selected.length === 0 ? (
            <span className="text-slate-400 truncate">{placeholder}</span>
          ) : (
            selected.map((crop) => (
              <span
                key={crop}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold max-w-full"
              >
                <span className="truncate max-w-[140px]">{crop}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleItem(crop);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      toggleItem(crop);
                    }
                  }}
                  className="hover:text-rose-600 cursor-pointer shrink-0"
                  aria-label={`Remove ${crop}`}
                >
                  <X className="w-2.5 h-2.5" />
                </span>
              </span>
            ))
          )}
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: coords.left,
              width: coords.width,
              ...(coords.openUp
                ? { bottom: window.innerHeight - coords.top }
                : { top: coords.top }),
              zIndex: 9999,
            }}
            className="bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-xs"
          >
            {allOptions.length > 5 && (
              <div className="p-1.5 border-b border-slate-100 bg-slate-50">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search crop..."
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            )}

            <div className="max-h-52 overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-2 text-[11px] text-slate-400">
                  No matching crops
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isChecked = selected.some(
                    (item) => item.toLowerCase() === opt.toLowerCase()
                  );
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleItem(opt)}
                      className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-emerald-50 transition ${
                        isChecked ? 'bg-emerald-50/70 text-emerald-900 font-semibold' : 'text-slate-700'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isChecked && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className="truncate">{opt}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-1.5 border-t border-slate-100 bg-slate-50 flex items-center gap-1">
              <input
                type="text"
                value={newOptText}
                onChange={(e) => setNewOptText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddOption();
                  }
                }}
                placeholder="Add custom crop..."
                className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="button"
                disabled={savingOpt || !newOptText.trim()}
                onClick={() => void handleAddOption()}
                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold inline-flex items-center gap-0.5 shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>

            <div className="px-2 py-1.5 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                {selected.length > 0 ? `${selected.length} selected` : 'None selected'}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
              >
                <Check className="w-3 h-3" />
                <span>Done</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const WASTELAND_TREATMENT_OPTIONS = [
  'Land Leveling',
  'Contour Bunding',
  'Continuous Contour Trench (CCT)',
  'Staggered Contour Trench (SCT)',
  'Water Absorption Trench (WAT)',
  'Stone Bunding',
  'Orchards',
  'Agroforestry',
  'Afforestation',
  'Pasture Development',
  'Silvipasture Development',
  'Vegetative Bunds',
  'Grass Sowing',
  'Compartment Bunding',
];

const NALA_TREATMENT_OPTIONS = [
  'Loose Boulder Structure (LBS)',
  'Gully Plugs (GP)',
  'Gabion',
  'Check Dam',
  'Earthen Gully Plug (EGP)',
  'Nala Bund / Silt Detention Tank',
  'Percolation Tank',
  'Boulder Check',
  'Nala Deepening / Desilting',
];

const CULTIVABLE_TREATMENT_OPTIONS = [
  'Farm Pond',
  'Farm Bunding',
  'Compartment Bunding',
  'Land Leveling',
  'Deep Ploughing',
  'Micro-irrigation',
  'Fodder Cultivation',
  'Grass / Vetiver Slip Plantation',
  'Shelterbelt / Windbreak Plantation',
  'Mixed & Intercropping',
  'Vegetable Cultivation',
  'Seed distribution',
  'Demonstration',
  'Organic Inputs',
  'Soil Health Management',
  'Crop Rotation',
  'SRI / Line Sowing',
  'Horticulture',
];

const IMPLEMENTING_AGENCY_OPTIONS = [
  'Village Watershed Committees (VWCs)',
  'Non-Government Organizations (NGOs)',
  'Krishi Vigyan Kendras (KVKs)',
  'State Agricultural Universities (SAUs)',
  'Empanelled technical support agencies (TSAs)',
  'Agriculture department',
  'Forest department',
  'Horticulture department',
  'Soil & Water Conservation',
  'District Panchayats',
  'Gram Panchayats',
  'Block Panchayats',
  'Irrigation department',
];

const OUTLET_OPTIONS = ['Pipe outlet', 'Stone outlet'];

const AFFORESTATION_SPECIES_OPTIONS = [
  'Babool',
  'Subabool',
  'Neem',
  'Karanj',
  'Shisham',
  'Khejri',
  'Gliricidia',
  'Bamboo',
  'Mahua',
  'Arjun',
  'Dek',
  'Poplar',
  'Tamarind',
  'Bael',
  'Lasoda',
  'Amla',
];

const PLANTATION_SPECIES_OPTIONS = [
  'Sagwan',
  'Sal',
  'Eucalyptus',
  'Siras',
  'Kachnar',
  'Amla',
  'Ber',
  'Khair',
  'Khamar',
  'Saja',
  'Palash',
  'Chironji',
  'Tendu',
  'Semal',
  'Kadam',
  'Amaltas',
  'Gulmohar',
  'Peepal',
  'Bargad',
];

const GRASS_STABILIZATION_OPTIONS = [
  'Khus',
  'Napier',
  'Stylo',
  'Dinanath',
  'Lemon Grass',
  'Anjan Grass',
  'Ketki',
];

const HORTICULTURE_SPECIES_OPTIONS = [
  'Mango',
  'Guava',
  'Pomegranate',
  'Papaya',
  'Banana',
  'Sitaphal',
  'Drumstick',
  'Kathal',
  'Jamun',
  'Litchi',
  'Sapota',
  'Karonda',
  'Phalsa',
  'Shahtoot',
  'Nashpati',
  'Amla',
  'Citrus species',
];

interface SpeciesOptionSource {
  fieldKey: string;
  defaultOptions: string[];
}

const getWastelandSpeciesSources = (
  activities: NetPlanData['wastelandActivities']
): SpeciesOptionSource[] => {
  const sources: SpeciesOptionSource[] = [];
  const seenKeys = new Set<string>();
  const addSource = (fieldKey: string, defaultOptions: string[]) => {
    if (seenKeys.has(fieldKey)) return;
    seenKeys.add(fieldKey);
    sources.push({ fieldKey, defaultOptions });
  };
  if (activities.afforestation) {
    addSource('netplan_species_plantation', PLANTATION_SPECIES_OPTIONS);
  }
  if (activities.fodderDevelopment) {
    addSource('netplan_species_grass', GRASS_STABILIZATION_OPTIONS);
  }
  if (activities.agroforestry) {
    addSource('netplan_species_afforestation', AFFORESTATION_SPECIES_OPTIONS);
  }
  if (activities.fruitFodder) {
    addSource('netplan_species_horticulture', HORTICULTURE_SPECIES_OPTIONS);
    addSource('netplan_species_grass', GRASS_STABILIZATION_OPTIONS);
  }
  return sources;
};

const getCultivableSpeciesSources = (
  activities: NetPlanData['cultivableActivities']
): SpeciesOptionSource[] => {
  if (activities.agriHorticulture) {
    return [
      {
        fieldKey: 'netplan_species_horticulture',
        defaultOptions: HORTICULTURE_SPECIES_OPTIONS,
      },
    ];
  }
  return [];
};

const sumSpeciesCounts = (
  speciesList: string[],
  countsMap: Record<string, string>
): string => {
  let hasAny = false;
  let total = 0;
  for (const sp of speciesList) {
    const raw = String(countsMap[sp] ?? '').trim();
    if (raw === '') continue;
    hasAny = true;
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) {
      total += Math.round(n);
    }
  }
  return hasAny ? String(total) : '';
};

const getEffectiveSpeciesCounts = (
  speciesList: string[],
  speciesCounts: Record<string, string> | undefined,
  legacyTotal: string | undefined
): Record<string, string> => {
  const existing = speciesCounts && typeof speciesCounts === 'object' ? speciesCounts : {};
  const hasAnyStored = Object.keys(existing).length > 0;
  if (!hasAnyStored && speciesList.length === 1 && String(legacyTotal ?? '').trim() !== '') {
    return { [speciesList[0]]: String(legacyTotal).trim() };
  }
  return existing;
};

const formatSpeciesCountsList = (
  serializedSpecies: string | undefined,
  speciesCounts: Record<string, string> | undefined
): string => {
  const list = parseCropTypes(serializedSpecies);
  if (list.length === 0) return '';
  const map = speciesCounts && typeof speciesCounts === 'object' ? speciesCounts : {};
  const hasAnyCount = list.some((sp) => String(map[sp] ?? '').trim() !== '');
  if (!hasAnyCount) return '';
  return list
    .map((sp) => `${sp}: ${String(map[sp] ?? '0').trim() || '0'}`)
    .join(', ');
};

interface SpeciesMultiSelectProps {
  sources: SpeciesOptionSource[];
  value: string;
  placeholder: string;
  onChange: (nextSerialized: string) => void;
}

function SpeciesMultiSelect({
  sources,
  value,
  placeholder,
  onChange,
}: SpeciesMultiSelectProps) {
  const { getOptions, canManageDropdowns, addDropdownOption } = usePortalConfig();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [newOptText, setNewOptText] = useState('');
  const [savingOpt, setSavingOpt] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(() => parseCropTypes(value), [value]);
  const primaryFieldKey = sources[0]?.fieldKey || '';

  const allOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const pushUnique = (opt: string) => {
      const clean = String(opt || '').trim();
      if (!clean) return;
      const k = clean.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(clean);
    };
    for (const s of selected) pushUnique(s);
    for (const src of sources) {
      const opts = getOptions(src.fieldKey, src.defaultOptions);
      for (const o of opts) pushUnique(o);
    }
    return out;
  }, [getOptions, sources, selected]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(240, rect.width);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 320 && rect.top > spaceBelow;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width: menuWidth,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  const toggleItem = (opt: string) => {
    const exists = selected.some((item) => item.toLowerCase() === opt.toLowerCase());
    const next = exists
      ? selected.filter((item) => item.toLowerCase() !== opt.toLowerCase())
      : [...selected, opt];
    onChange(serializeCropTypes(next));
  };

  const handleAddOption = async () => {
    const clean = newOptText.replace(/,/g, ' ').trim();
    if (!clean || savingOpt) return;
    setSavingOpt(true);
    try {
      if (canManageDropdowns && primaryFieldKey) {
        await addDropdownOption(primaryFieldKey, clean);
      }
      if (!selected.some((s) => s.toLowerCase() === clean.toLowerCase())) {
        onChange(serializeCropTypes([...selected, clean]));
      }
      setNewOptText('');
    } finally {
      setSavingOpt(false);
    }
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-h-[30px] px-2 py-1 rounded border text-left text-xs flex items-center justify-between gap-1.5 transition ${
          open
            ? 'border-emerald-500 bg-white ring-1 ring-emerald-500'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <div className="flex flex-wrap gap-1 min-w-0 flex-1">
          {selected.length === 0 ? (
            <span className="text-slate-400 truncate">{placeholder}</span>
          ) : (
            selected.map((sp) => (
              <span
                key={sp}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold max-w-full"
              >
                <span className="truncate max-w-[130px]">{sp}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleItem(sp);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      toggleItem(sp);
                    }
                  }}
                  className="hover:text-rose-600 cursor-pointer shrink-0"
                  aria-label={`Remove ${sp}`}
                >
                  <X className="w-2.5 h-2.5" />
                </span>
              </span>
            ))
          )}
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: coords.left,
              width: coords.width,
              ...(coords.openUp
                ? { bottom: window.innerHeight - coords.top }
                : { top: coords.top }),
              zIndex: 9999,
            }}
            className="bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-xs"
          >
            {allOptions.length > 5 && (
              <div className="p-1.5 border-b border-slate-100 bg-slate-50">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search species..."
                  className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            )}

            <div className="max-h-52 overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-2 text-[11px] text-slate-400">
                  No matching species
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isChecked = selected.some(
                    (item) => item.toLowerCase() === opt.toLowerCase()
                  );
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleItem(opt)}
                      className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-emerald-50 transition ${
                        isChecked
                          ? 'bg-emerald-50/70 text-emerald-900 font-semibold'
                          : 'text-slate-700'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isChecked && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className="truncate">{opt}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-1.5 border-t border-slate-100 bg-slate-50 flex items-center gap-1">
              <input
                type="text"
                value={newOptText}
                onChange={(e) => setNewOptText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddOption();
                  }
                }}
                placeholder="Add custom species..."
                className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="button"
                disabled={savingOpt || !newOptText.trim()}
                onClick={() => void handleAddOption()}
                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold inline-flex items-center gap-0.5 shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>

            <div className="px-2 py-1.5 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                {selected.length > 0 ? `${selected.length} selected` : 'None selected'}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
              >
                <Check className="w-3 h-3" />
                <span>Done</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

interface PerSpeciesCountInputsProps {
  speciesList: string[];
  speciesCounts: Record<string, string>;
  totalValue: string;
  onChangeSpeciesCount: (species: string, count: string) => void;
  onChangeFallbackTotal: (count: string) => void;
}

function PerSpeciesCountInputs({
  speciesList,
  speciesCounts,
  totalValue,
  onChangeSpeciesCount,
  onChangeFallbackTotal,
}: PerSpeciesCountInputsProps) {
  if (speciesList.length === 0) {
    return (
      <input
        type="number"
        step="1"
        min="0"
        value={totalValue}
        onChange={(e) => onChangeFallbackTotal(e.target.value)}
        placeholder="0"
        className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
      />
    );
  }

  return (
    <div className="space-y-1">
      {speciesList.map((sp) => (
        <div key={sp} className="flex items-center justify-between gap-1.5">
          <span
            className="text-[10px] font-semibold text-slate-600 truncate max-w-[100px]"
            title={sp}
          >
            {sp}
          </span>
          <input
            type="number"
            step="1"
            min="0"
            value={speciesCounts[sp] ?? ''}
            onChange={(e) => onChangeSpeciesCount(sp, e.target.value)}
            placeholder="0"
            aria-label={`Number of ${sp} plants`}
            className="w-16 shrink-0 px-1.5 py-1 rounded border border-slate-300 bg-white text-xs text-right focus:ring-1 focus:ring-emerald-500 outline-none"
          />
        </div>
      ))}
      {speciesList.length > 1 && (
        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200 text-[10px] font-bold text-emerald-800">
          <span>Total</span>
          <span className="tabular-nums pr-1">{totalValue || '0'}</span>
        </div>
      )}
    </div>
  );
}

interface TreatmentSingleSelectProps {
  fieldKey: string;
  defaultOptions: string[];
  value: string;
  placeholder: string;
  accent?: 'emerald' | 'sky';
  onChange: (nextVal: string) => void;
}

function TreatmentSingleSelect({
  fieldKey,
  defaultOptions,
  value,
  placeholder,
  accent = 'emerald',
  onChange,
}: TreatmentSingleSelectProps) {
  const { getOptions, canManageDropdowns, addDropdownOption } = usePortalConfig();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [newOptText, setNewOptText] = useState('');
  const [savingOpt, setSavingOpt] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const trimmedVal = String(value || '').trim();

  const allOptions = useMemo(() => {
    const base = getOptions(fieldKey, defaultOptions);
    const seen = new Set<string>();
    const out: string[] = [];
    if (trimmedVal && !base.some((b) => b.toLowerCase() === trimmedVal.toLowerCase())) {
      seen.add(trimmedVal.toLowerCase());
      out.push(trimmedVal);
    }
    for (const opt of base) {
      const clean = String(opt || '').trim();
      if (!clean) continue;
      const k = clean.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(clean);
    }
    return out;
  }, [getOptions, fieldKey, defaultOptions, trimmedVal]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(250, rect.width);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 280 && rect.top > spaceBelow;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width: menuWidth,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  const handleSelect = (opt: string) => {
    onChange(opt);
    setQuery('');
    setOpen(false);
  };

  const handleAddOption = async () => {
    const clean = newOptText.trim();
    if (!clean || savingOpt) return;
    setSavingOpt(true);
    try {
      if (canManageDropdowns && fieldKey) {
        await addDropdownOption(fieldKey, clean);
      }
      onChange(clean);
      setNewOptText('');
      setQuery('');
      setOpen(false);
    } finally {
      setSavingOpt(false);
    }
  };

  const isSky = accent === 'sky';
  const activeBorder = isSky
    ? 'border-sky-500 bg-white ring-1 ring-sky-500'
    : 'border-emerald-500 bg-white ring-1 ring-emerald-500';
  const focusRing = isSky ? 'focus:ring-sky-500' : 'focus:ring-emerald-500';
  const itemHover = isSky ? 'hover:bg-sky-50' : 'hover:bg-emerald-50';
  const itemActive = isSky
    ? 'bg-sky-50/80 text-sky-900 font-semibold'
    : 'bg-emerald-50/80 text-emerald-900 font-semibold';
  const checkColor = isSky ? 'text-sky-600' : 'text-emerald-600';
  const addBtnClass = isSky
    ? 'bg-sky-600 hover:bg-sky-700'
    : 'bg-emerald-600 hover:bg-emerald-700';

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-h-[30px] px-2 py-1.5 rounded border text-left text-xs flex items-center justify-between gap-1.5 transition ${
          open
            ? activeBorder
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <span className={`truncate flex-1 min-w-0 ${trimmedVal ? 'text-slate-800' : 'text-slate-400'}`}>
          {trimmedVal || placeholder}
        </span>
        <span className="flex items-center gap-0.5 shrink-0">
          {trimmedVal && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
              aria-label="Clear selection"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: coords.left,
              width: coords.width,
              ...(coords.openUp
                ? { bottom: window.innerHeight - coords.top }
                : { top: coords.top }),
              zIndex: 9999,
            }}
            className="bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-xs"
          >
            {allOptions.length > 5 && (
              <div className="p-1.5 border-b border-slate-100 bg-slate-50">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search option..."
                  className={`w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 ${focusRing}`}
                />
              </div>
            )}

            <div className="max-h-56 overflow-y-auto py-1">
              {trimmedVal && !query.trim() && (
                <button
                  type="button"
                  onClick={() => handleSelect('')}
                  className="w-full px-2.5 py-1.5 text-left text-slate-400 hover:bg-slate-50 border-b border-slate-100 italic"
                >
                  -- Clear selection --
                </button>
              )}
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-2 text-[11px] text-slate-400">
                  No matching options
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = trimmedVal.toLowerCase() === opt.toLowerCase();
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleSelect(opt)}
                      className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 transition ${itemHover} ${
                        isSelected ? itemActive : 'text-slate-700'
                      }`}
                    >
                      <span className="truncate">{opt}</span>
                      {isSelected && <Check className={`w-3.5 h-3.5 shrink-0 ${checkColor}`} />}
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-1.5 border-t border-slate-100 bg-slate-50 flex items-center gap-1">
              <input
                type="text"
                value={newOptText}
                onChange={(e) => setNewOptText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddOption();
                  }
                }}
                placeholder="Add custom option..."
                className={`flex-1 min-w-0 px-2 py-1 rounded border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 ${focusRing}`}
              />
              <button
                type="button"
                disabled={savingOpt || !newOptText.trim()}
                onClick={() => void handleAddOption()}
                className={`px-2 py-1 rounded ${addBtnClass} disabled:opacity-40 text-white font-semibold inline-flex items-center gap-0.5 shrink-0`}
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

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
  areaCoveredHa: '',
  lengthM: '',
  widthM: '',
  heightM: '',
  plantCount: '',
  plantType: '',
  speciesCounts: {},
  implementingAgency: '',
});

const createNalaWorkRow = (): NetPlanNalaWorkRow => ({
  id: generateId(),
  treatmentType: '',
  number: '',
  areaCoveredHa: '',
  lengthM: '',
  widthM: '',
  avgHeightM: '',
  totalEarthworkCum: '',
  implementingAgency: '',
});

const createCultivableWorkRow = (): NetPlanCultivableWorkRow => ({
  id: generateId(),
  irrigationType: '',
  treatmentType: '',
  bundNo: '',
  number: '',
  areaCoveredHa: '',
  proposedLength: '',
  currentDimensions: '',
  proposedDimensions: '',
  outlet: '',
  plantSpeciesName: '',
  plantCount: '',
  speciesCounts: {},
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
  const [lang, setLang] = useNetPlanLang();
  const t = NP_TEXT[lang];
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
  const [registryViewMode, setRegistryViewMode] = useState<'summary' | 'detailed'>('summary');
  const [viewingRecord, setViewingRecord] = useState<Form10NetPlanRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Form10NetPlanRecord | null>(null);

  // Derived totals
  const computedSumAreaHa = useMemo(
    () => Number((toNum(irrigatedLandHa) + toNum(unirrigatedLandHa) + toNum(wastelandHa)).toFixed(3)),
    [irrigatedLandHa, unirrigatedLandHa, wastelandHa]
  );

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
  const isLandRecordLocked = Boolean(linkedLandRecord);

  const formatLrHa = (val: string | number | null | undefined): string => {
    const num = Number(toNum(val ?? 0).toFixed(3));
    return Number.isFinite(num) && num >= 0 ? String(num) : '0';
  };

  // Authoritative values strictly derived from linked Land Record when selected
  const effectiveWastelandHaStr = isLandRecordLocked
    ? formatLrHa(linkedLandRecord!.barrenWastelandNonAgriAreaHa)
    : wastelandHa;
  const effectiveBushesLandHaStr = isLandRecordLocked
    ? formatLrHa(linkedLandRecord!.bushesScrubLandAreaHa)
    : netPlanData.wastelandBreakdown.bushesLandHa;
  const effectiveStonyLandHaStr = isLandRecordLocked
    ? formatLrHa(linkedLandRecord!.stonyLandAreaHa)
    : netPlanData.wastelandBreakdown.stonyLandHa;
  const effectiveGrazingLandHaStr = isLandRecordLocked
    ? formatLrHa(linkedLandRecord!.fodderPastureAreaHa)
    : netPlanData.wastelandBreakdown.grazingLandHa;
  const effectiveTotalAreaHa = useMemo(() => {
    if (isLandRecordLocked) {
      return Number(toNum(linkedLandRecord!.totalLandHoldingHa).toFixed(3));
    }
    if (manualTotalArea.trim() !== '') return Number(toNum(manualTotalArea).toFixed(3));
    return Number(
      (toNum(irrigatedLandHa) + toNum(unirrigatedLandHa) + toNum(effectiveWastelandHaStr)).toFixed(3)
    );
  }, [
    isLandRecordLocked,
    linkedLandRecord,
    manualTotalArea,
    irrigatedLandHa,
    unirrigatedLandHa,
    effectiveWastelandHaStr,
  ]);

  // Kul Rakba dropdown options (used only when no Land Record is linked)
  const kulRakbaOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    const addOpt = (num: number, desc: string) => {
      if (!Number.isFinite(num) || num <= 0) return;
      const val = String(Number(num.toFixed(3)));
      const key = Number(num.toFixed(3)).toFixed(3);
      if (seen.has(key)) return;
      seen.add(key);
      opts.push({ value: val, label: `${Number(num.toFixed(3)).toFixed(2)} ${t.unitHa} — ${desc}` });
    };

    if (computedSumAreaHa > 0) {
      addOpt(computedSumAreaHa, t.basic.rakbaComputedSum);
    }

    const manualNum = toNum(manualTotalArea);
    if (manualTotalArea.trim() !== '' && manualNum > 0) {
      addOpt(manualNum, t.basic.rakbaSaved);
    }

    return opts;
  }, [computedSumAreaHa, manualTotalArea, t]);

  const applyLandRecordFields = (lr: LandRecord) => {
    const lrWastelandStr = formatLrHa(lr.barrenWastelandNonAgriAreaHa);
    setKhasraNo(lr.khasraNumber || '');
    setManualTotalArea(formatLrHa(lr.totalLandHoldingHa));
    setWastelandHa(lrWastelandStr);
    setNetPlanData((prev) => ({
      ...prev,
      wastelandBreakdown: {
        bushesLandHa: formatLrHa(lr.bushesScrubLandAreaHa),
        stonyLandHa: formatLrHa(lr.stonyLandAreaHa),
        grazingLandHa: formatLrHa(lr.fodderPastureAreaHa),
      },
      landCapability: {
        ...prev.landCapability,
        wasteland: {
          ...prev.landCapability.wasteland,
          areaHa: lrWastelandStr,
        },
      },
    }));
  };

  const clearLandRecordFields = () => {
    setKhasraNo('');
    setManualTotalArea('');
    setWastelandHa('');
    setNetPlanData((prev) => ({
      ...prev,
      wastelandBreakdown: {
        bushesLandHa: '',
        stonyLandHa: '',
        grazingLandHa: '',
      },
      landCapability: {
        ...prev.landCapability,
        wasteland: {
          ...prev.landCapability.wasteland,
          areaHa: '',
        },
      },
    }));
  };

  const handleKhasraSelect = (recordId: string) => {
    setSelectedLandRecordId(recordId);
    if (!recordId) {
      clearLandRecordFields();
      return;
    }
    const lr = beneficiaryLandRecords.find((item) => item.id === recordId) || null;
    if (!lr) {
      clearLandRecordFields();
      return;
    }
    applyLandRecordFields(lr);
  };

  // Auto-select when a farmer has exactly one Land Record (new entry)
  useEffect(() => {
    if (editingId || selectedLandRecordId) return;
    if (beneficiaryLandRecords.length === 1) {
      const onlyLr = beneficiaryLandRecords[0];
      setSelectedLandRecordId(onlyLr.id);
      applyLandRecordFields(onlyLr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beneficiaryLandRecords, editingId, selectedLandRecordId]);

  const wastelandBreakdownTotalHa = useMemo(
    () =>
      Number(
        (
          toNum(effectiveGrazingLandHaStr) +
          toNum(effectiveBushesLandHaStr) +
          toNum(effectiveStonyLandHaStr)
        ).toFixed(3)
      ),
    [effectiveGrazingLandHaStr, effectiveBushesLandHaStr, effectiveStonyLandHaStr]
  );

  const wastelandTargetHa = useMemo(
    () => Number(toNum(effectiveWastelandHaStr).toFixed(3)),
    [effectiveWastelandHaStr]
  );
  // Enforce manual equality check only when values are NOT locked from a Land Record
  const isWastelandMismatch =
    !isLandRecordLocked &&
    Math.abs(wastelandTargetHa - wastelandBreakdownTotalHa) > 1e-3 &&
    (wastelandTargetHa > 0 || wastelandBreakdownTotalHa > 0);

  const seasonCropAreaSummaries = useMemo(() => {
    const map = new Map<string, { key: string; rawLabel: string; totalHa: number }>();
    for (const row of netPlanData.cultivationRows) {
      const areaVal = Math.max(0, toNum(row.areaHa));
      if (areaVal <= 0) continue;
      const bucket = normalizeSeasonBucket(row.season);
      const existing = map.get(bucket.key);
      if (existing) {
        existing.totalHa += areaVal;
      } else {
        map.set(bucket.key, {
          key: bucket.key,
          rawLabel: bucket.rawLabel,
          totalHa: areaVal,
        });
      }
    }
    return Array.from(map.values())
      .map((entry) => {
        const totalHa = Number(entry.totalHa.toFixed(3));
        const isExceeded = totalHa > 0 && totalHa - effectiveTotalAreaHa > 0.01;
        return { ...entry, totalHa, isExceeded };
      })
      .sort((a, b) => {
        const orderA = SEASON_BUCKET_ORDER[a.key] ?? 50;
        const orderB = SEASON_BUCKET_ORDER[b.key] ?? 50;
        if (orderA !== orderB) return orderA - orderB;
        return a.rawLabel.localeCompare(b.rawLabel);
      });
  }, [netPlanData.cultivationRows, effectiveTotalAreaHa]);

  const exceededSeasonSummaries = useMemo(
    () => seasonCropAreaSummaries.filter((s) => s.isExceeded),
    [seasonCropAreaSummaries]
  );

  const exceededSeasonKeys = useMemo(
    () => new Set(exceededSeasonSummaries.map((s) => s.key)),
    [exceededSeasonSummaries]
  );

  const isCultivatedAreaExceeded = exceededSeasonSummaries.length > 0;

  const wastelandSpeciesSources = useMemo(
    () => getWastelandSpeciesSources(netPlanData.wastelandActivities),
    [netPlanData.wastelandActivities]
  );

  const cultivableSpeciesSources = useMemo(
    () => getCultivableSpeciesSources(netPlanData.cultivableActivities),
    [netPlanData.cultivableActivities]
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
    clearLandRecordFields();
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
    clearLandRecordFields();
  };

  // Updaters for Page 1
  const updateCultivationRow = (
    id: string,
    field: keyof Omit<NetPlanCultivationRow, 'id'>,
    value: string
  ) => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivationRows: prev.cultivationRows.map((row) => {
        if (row.id !== id) return row;
        if (field === 'season') {
          const nextFieldKey = getCropFieldKeyForSeason(value);
          const nextDefaults = getCropOptionsForSeason(value);
          const allowedCrops = nextFieldKey
            ? getOptions(nextFieldKey, nextDefaults)
            : nextDefaults;
          const allowedLower = new Set(allowedCrops.map((c) => c.toLowerCase()));
          const kept = parseCropTypes(row.cropType).filter((c) =>
            allowedLower.has(c.toLowerCase())
          );
          return { ...row, season: value, cropType: serializeCropTypes(kept) };
        }
        return { ...row, [field]: value };
      }),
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
    if (isLandRecordLocked && col === 'wasteland' && field === 'areaHa') {
      return;
    }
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

  const updateWastelandSpeciesSelection = (id: string, nextSerialized: string) => {
    const nextSpecies = parseCropTypes(nextSerialized);
    setNetPlanData((prev) => ({
      ...prev,
      wastelandWorks: prev.wastelandWorks.map((row) => {
        if (row.id !== id) return row;
        const prevSpecies = parseCropTypes(row.plantType);
        const prevCounts = getEffectiveSpeciesCounts(prevSpecies, row.speciesCounts, row.plantCount);
        const nextCounts: Record<string, string> = {};
        for (const sp of nextSpecies) {
          if (Object.prototype.hasOwnProperty.call(prevCounts, sp)) {
            nextCounts[sp] = prevCounts[sp];
          }
        }
        return {
          ...row,
          plantType: nextSerialized,
          speciesCounts: nextCounts,
          plantCount: nextSpecies.length > 0 ? sumSpeciesCounts(nextSpecies, nextCounts) : '',
        };
      }),
    }));
  };

  const updateWastelandSpeciesCount = (id: string, species: string, countVal: string) => {
    setNetPlanData((prev) => ({
      ...prev,
      wastelandWorks: prev.wastelandWorks.map((row) => {
        if (row.id !== id) return row;
        const speciesList = parseCropTypes(row.plantType);
        const baseCounts = getEffectiveSpeciesCounts(speciesList, row.speciesCounts, row.plantCount);
        const nextCounts = { ...baseCounts, [species]: countVal };
        return {
          ...row,
          speciesCounts: nextCounts,
          plantCount: sumSpeciesCounts(speciesList, nextCounts),
        };
      }),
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

  const updateCultivableSpeciesSelection = (id: string, nextSerialized: string) => {
    const nextSpecies = parseCropTypes(nextSerialized);
    setNetPlanData((prev) => ({
      ...prev,
      cultivableWorks: prev.cultivableWorks.map((row) => {
        if (row.id !== id) return row;
        const prevSpecies = parseCropTypes(row.plantSpeciesName);
        const prevCounts = getEffectiveSpeciesCounts(prevSpecies, row.speciesCounts, row.plantCount);
        const nextCounts: Record<string, string> = {};
        for (const sp of nextSpecies) {
          if (Object.prototype.hasOwnProperty.call(prevCounts, sp)) {
            nextCounts[sp] = prevCounts[sp];
          }
        }
        return {
          ...row,
          plantSpeciesName: nextSerialized,
          speciesCounts: nextCounts,
          plantCount: nextSpecies.length > 0 ? sumSpeciesCounts(nextSpecies, nextCounts) : '',
        };
      }),
    }));
  };

  const updateCultivableSpeciesCount = (id: string, species: string, countVal: string) => {
    setNetPlanData((prev) => ({
      ...prev,
      cultivableWorks: prev.cultivableWorks.map((row) => {
        if (row.id !== id) return row;
        const speciesList = parseCropTypes(row.plantSpeciesName);
        const baseCounts = getEffectiveSpeciesCounts(speciesList, row.speciesCounts, row.plantCount);
        const nextCounts = { ...baseCounts, [species]: countVal };
        return {
          ...row,
          speciesCounts: nextCounts,
          plantCount: sumSpeciesCounts(speciesList, nextCounts),
        };
      }),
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
      setFormError(t.errors.missingGeo(missingGeoFields.join(', ')));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!farmerName.trim() || !uniqueId.trim()) {
      setFormError(t.errors.missingFarmer);
      setActivePage(1);
      return;
    }

    const missingPeriodFields: string[] = [];
    if (!planYear.trim()) missingPeriodFields.push('Year');
    if (!planMonth.trim()) missingPeriodFields.push('Month');
    if (!planDate.trim()) missingPeriodFields.push(t.planDateLabel);
    if (missingPeriodFields.length > 0) {
      setFormError(t.errors.missingPeriod(missingPeriodFields.join(', ')));
      setActivePage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (isCultivatedAreaExceeded) {
      const firstExceeded = exceededSeasonSummaries[0];
      const seasonLabel = firstExceeded.rawLabel
        ? translateNetPlanOption(firstExceeded.rawLabel, lang)
        : t.cultivation.unspecifiedSeason;
      setFormError(
        t.errors.cultivatedAreaExceeded(
          seasonLabel,
          firstExceeded.totalHa.toFixed(2),
          effectiveTotalAreaHa.toFixed(2)
        )
      );
      setActivePage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (isWastelandMismatch) {
      setFormError(
        t.errors.wastelandMismatch(
          wastelandTargetHa.toFixed(2),
          wastelandBreakdownTotalHa.toFixed(2),
          toNum(netPlanData.wastelandBreakdown.bushesLandHa).toFixed(2),
          toNum(netPlanData.wastelandBreakdown.stonyLandHa).toFixed(2),
          toNum(netPlanData.wastelandBreakdown.grazingLandHa).toFixed(2)
        )
      );
      setActivePage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
      wastelandHa: Number(toNum(effectiveWastelandHaStr).toFixed(3)),
      netPlanData: {
        ...netPlanData,
        wastelandBreakdown: {
          bushesLandHa: effectiveBushesLandHaStr,
          stonyLandHa: effectiveStonyLandHaStr,
          grazingLandHa: effectiveGrazingLandHaStr,
        },
        landCapability: {
          ...netPlanData.landCapability,
          wasteland: {
            ...netPlanData.landCapability.wasteland,
            areaHa: isLandRecordLocked
              ? effectiveWastelandHaStr
              : netPlanData.landCapability.wasteland.areaHa,
          },
        },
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
    setKhasraNo(matchedLr ? matchedLr.khasraNumber || record.khasraNo || '' : record.khasraNo || '');
    const pDate = record.planDate || record.entryDate || '';
    setPlanDate(pDate);
    const derived = deriveYearMonthFromDate(pDate);
    setPlanYear(derived.fyYear || '');
    setPlanMonth(derived.month || record.month || '');
    setIrrigatedLandHa(record.irrigatedLandHa ? String(record.irrigatedLandHa) : '');
    setUnirrigatedLandHa(record.unirrigatedLandHa ? String(record.unirrigatedLandHa) : '');
    if (matchedLr) {
      const matchedWastelandStr = formatLrHa(matchedLr.barrenWastelandNonAgriAreaHa);
      setWastelandHa(matchedWastelandStr);
      setManualTotalArea(formatLrHa(matchedLr.totalLandHoldingHa));
      setNetPlanData({
        ...normalizedData,
        wastelandBreakdown: {
          bushesLandHa: formatLrHa(matchedLr.bushesScrubLandAreaHa),
          stonyLandHa: formatLrHa(matchedLr.stonyLandAreaHa),
          grazingLandHa: formatLrHa(matchedLr.fodderPastureAreaHa),
        },
        landCapability: {
          ...normalizedData.landCapability,
          wasteland: {
            ...normalizedData.landCapability.wasteland,
            areaHa: matchedWastelandStr,
          },
        },
      });
    } else {
      setWastelandHa(record.wastelandHa ? String(record.wastelandHa) : '');
      setManualTotalArea(
        record.totalAreaHa && record.totalAreaHa > 0
          ? String(Number(record.totalAreaHa.toFixed(3)))
          : ''
      );
      setNetPlanData(normalizedData);
    }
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
        .map((i) => t.page2.activities[i.key])
        .join(', ');
      const cultivableActs = CULTIVABLE_ACTIVITY_ITEMS.filter(
        (i) => data.cultivableActivities[i.key]
      )
        .map((i) => t.page3.activities[i.key])
        .join(', ');
      const plants = data.wastelandWorks.reduce(
        (s, r) => s + Math.max(0, Math.round(toNum(r.plantCount))),
        0
      );
      const earthwork = data.nalaWorks.reduce((s, r) => s + toNum(r.totalEarthworkCum), 0);

      return {
        'S.No': idx + 1,
        [t.csv.village]: rec.village,
        [t.csv.farmer]: rec.farmerName,
        [t.csv.familyId]: data.familyUniqueId || '',
        [t.csv.uniqueId]: rec.uniqueId || '',
        [t.csv.khasra]: rec.khasraNo || '',
        [t.csv.planDate]: rec.planDate || '',
        [t.csv.totalArea]: rec.totalAreaHa,
        [t.csv.irrigated]: rec.irrigatedLandHa,
        [t.csv.unirrigated]: rec.unirrigatedLandHa,
        [t.csv.wasteland]: rec.wastelandHa,
        [t.csv.grazing]: data.wastelandBreakdown.grazingLandHa,
        [t.csv.bushes]: data.wastelandBreakdown.bushesLandHa,
        [t.csv.stony]: data.wastelandBreakdown.stonyLandHa,
        [t.csv.wastelandActs]: wastelandActs,
        [t.csv.wastelandCount]: data.wastelandWorks.filter((r) => r.treatment.trim()).length,
        [t.csv.plantCount]: plants,
        [t.csv.nalaCount]: data.nalaWorks.filter((r) => r.treatmentType.trim()).length,
        [t.csv.nalaEarthwork]: Number(earthwork.toFixed(2)),
        [t.csv.cultivableActs]: cultivableActs,
        [t.csv.cultivableCount]: data.cultivableWorks.filter((r) => r.treatmentType.trim()).length,
        [t.csv.sigFarmer]: data.signatures.farmerCouple,
        [t.csv.sigTech]: data.signatures.technicalWorker,
        [t.csv.sigVasundhara]: data.signatures.vasundharaSevak,
        [t.csv.sigCommunity]: data.signatures.communityOrganizer,
      };
    });
    onExportCSV(rows, 'Bhumi_Niyojan_Patrika_Form10');
  };

  const detailedNetPlanEntries = useMemo(() => {
    const entries: Array<{
      key: string;
      record: Form10NetPlanRecord;
      isFirstRowOfPlan: boolean;
      rowNumber: number;
      cells: Record<string, string | number>;
    }> = [];

    const hasCultRow = (r: NetPlanCultivationRow) =>
      Boolean(
        r.season?.trim() ||
          r.cropType?.trim() ||
          r.areaHa?.trim() ||
          r.grainProduction?.trim() ||
          r.fodderProduction?.trim()
      );
    const hasWlRow = (r: NetPlanWastelandWorkRow) =>
      Boolean(
        r.treatment?.trim() ||
          r.areaCoveredHa?.trim() ||
          r.lengthM?.trim() ||
          r.widthM?.trim() ||
          r.heightM?.trim() ||
          r.plantType?.trim() ||
          r.plantCount?.trim() ||
          r.implementingAgency?.trim()
      );
    const hasNalaRow = (r: NetPlanNalaWorkRow) =>
      Boolean(
        r.treatmentType?.trim() ||
          r.number?.trim() ||
          r.areaCoveredHa?.trim() ||
          r.lengthM?.trim() ||
          r.widthM?.trim() ||
          r.avgHeightM?.trim() ||
          r.totalEarthworkCum?.trim() ||
          r.implementingAgency?.trim()
      );
    const hasCultWorkRow = (r: NetPlanCultivableWorkRow) =>
      Boolean(
        r.treatmentType?.trim() ||
          r.bundNo?.trim() ||
          r.number?.trim() ||
          r.areaCoveredHa?.trim() ||
          r.proposedLength?.trim() ||
          r.currentDimensions?.trim() ||
          r.proposedDimensions?.trim() ||
          r.outlet?.trim() ||
          r.plantSpeciesName?.trim() ||
          r.plantCount?.trim() ||
          r.plantTypeAndCount?.trim()
      );

    let serial = 0;
    filteredRecords.forEach((rec, planIdx) => {
      const d = normalizeNetPlanData(rec.netPlanData);
      const cultRows = d.cultivationRows.filter(hasCultRow);
      const wlRows = d.wastelandWorks.filter(hasWlRow);
      const nalaRows = d.nalaWorks.filter(hasNalaRow);
      const cultWorkRows = d.cultivableWorks.filter(hasCultWorkRow);
      const maxLen = Math.max(1, cultRows.length, wlRows.length, nalaRows.length, cultWorkRows.length);

      const wastelandActs = WASTELAND_ACTIVITY_ITEMS.filter(
        (i) => d.wastelandActivities[i.key]
      )
        .map((i) => t.page2.activities[i.key])
        .join(', ');
      const cultivableActs = CULTIVABLE_ACTIVITY_ITEMS.filter(
        (i) => d.cultivableActivities[i.key]
      )
        .map((i) => t.page3.activities[i.key])
        .join(', ');

      for (let i = 0; i < maxLen; i += 1) {
        serial += 1;
        const isFirst = i === 0;
        const c = cultRows[i];
        const w = wlRows[i];
        const n = nalaRows[i];
        const cw = cultWorkRows[i];

        const wlSpeciesBreakdown = w
          ? formatSpeciesCountsList(w.plantType, w.speciesCounts)
          : '';
        const cwSpeciesDisplay = cw
          ? cw.plantSpeciesName || (!cw.plantCount && cw.plantTypeAndCount ? cw.plantTypeAndCount : '')
          : '';
        const cwSpeciesBreakdown = cw
          ? formatSpeciesCountsList(cw.plantSpeciesName, cw.speciesCounts)
          : '';

        entries.push({
          key: `${rec.id}-${i}`,
          record: rec,
          isFirstRowOfPlan: isFirst,
          rowNumber: i + 1,
          cells: {
            'S.No': serial,
            'Plan #': `${planIdx + 1}.${i + 1}`,
            Organization: isFirst ? rec.organizationName || '' : '',
            Project: isFirst ? rec.projectName || '' : '',
            State: isFirst ? rec.stateName || '' : '',
            District: isFirst ? rec.districtName || '' : '',
            Tehsil: isFirst ? rec.tehsilName || '' : '',
            Block: isFirst ? rec.blockName || '' : '',
            Cluster: isFirst ? rec.clusterName || '' : '',
            'Gram Panchayat': isFirst ? rec.gramPanchayat || '' : '',
            Village: rec.village || '',
            Month: isFirst ? rec.month || '' : '',
            'Plan Date': rec.planDate || '',
            'Farmer Name': rec.farmerName || '',
            'Farmer Unique ID': rec.uniqueId || '',
            'Family Unique ID': d.familyUniqueId || '',
            'Khasra No.': rec.khasraNo || '',

            'Total Area / Kul Rakba (ha)': isFirst ? Number(rec.totalAreaHa || 0).toFixed(2) : '',
            'Irrigated Land (ha)': isFirst ? Number(rec.irrigatedLandHa || 0).toFixed(2) : '',
            'Unirrigated Land (ha)': isFirst ? Number(rec.unirrigatedLandHa || 0).toFixed(2) : '',
            'Barren / Wasteland (ha)': isFirst ? Number(rec.wastelandHa || 0).toFixed(2) : '',
            'Bushes / Scrub Land (ha)': isFirst ? d.wastelandBreakdown.bushesLandHa || '' : '',
            'Stony Land (ha)': isFirst ? d.wastelandBreakdown.stonyLandHa || '' : '',
            'Fodder / Pasture Area (ha)': isFirst ? d.wastelandBreakdown.grazingLandHa || '' : '',

            'Crop Season': c?.season ? translateNetPlanOption(c.season, lang) : '',
            'Crop Irr. / Unirr.': c?.irrigationType ? translateNetPlanOption(c.irrigationType, lang) : '',
            'Crop Type': c?.cropType || '',
            'Crop Area (ha)': c?.areaHa || '',
            'Grain Production': c?.grainProduction || '',
            'Fodder Production': c?.fodderProduction || '',

            'Cap. Irr. Area (ha)': isFirst ? d.landCapability.irrigated.areaHa || '' : '',
            'Cap. Irr. Slope (%)': isFirst ? d.landCapability.irrigated.slopePct || '' : '',
            'Cap. Irr. Soil Depth (cm)': isFirst ? d.landCapability.irrigated.soilDepthCm || '' : '',
            'Cap. Irr. Soil Type': isFirst && d.landCapability.irrigated.soilType
              ? translateNetPlanOption(d.landCapability.irrigated.soilType, lang)
              : '',
            'Cap. Irr. Erosion': isFirst && d.landCapability.irrigated.erosionStatus
              ? translateNetPlanOption(d.landCapability.irrigated.erosionStatus, lang)
              : '',

            'Cap. Unirr. Area (ha)': isFirst ? d.landCapability.unirrigated.areaHa || '' : '',
            'Cap. Unirr. Slope (%)': isFirst ? d.landCapability.unirrigated.slopePct || '' : '',
            'Cap. Unirr. Soil Depth (cm)': isFirst ? d.landCapability.unirrigated.soilDepthCm || '' : '',
            'Cap. Unirr. Soil Type': isFirst && d.landCapability.unirrigated.soilType
              ? translateNetPlanOption(d.landCapability.unirrigated.soilType, lang)
              : '',
            'Cap. Unirr. Erosion': isFirst && d.landCapability.unirrigated.erosionStatus
              ? translateNetPlanOption(d.landCapability.unirrigated.erosionStatus, lang)
              : '',

            'Cap. WL Area (ha)': isFirst ? d.landCapability.wasteland.areaHa || '' : '',
            'Cap. WL Slope (%)': isFirst ? d.landCapability.wasteland.slopePct || '' : '',
            'Cap. WL Soil Depth (cm)': isFirst ? d.landCapability.wasteland.soilDepthCm || '' : '',
            'Cap. WL Soil Type': isFirst && d.landCapability.wasteland.soilType
              ? translateNetPlanOption(d.landCapability.wasteland.soilType, lang)
              : '',
            'Cap. WL Erosion': isFirst && d.landCapability.wasteland.erosionStatus
              ? translateNetPlanOption(d.landCapability.wasteland.erosionStatus, lang)
              : '',

            'Wasteland Activities': isFirst ? wastelandActs : '',
            'WL Treatment': w?.treatment || '',
            'WL Area covered (ha)': w?.areaCoveredHa || '',
            'WL Length (m)': w?.lengthM || '',
            'WL Width (m)': w?.widthM || '',
            'WL Height (m)': w?.heightM || '',
            'WL Plant Species': w?.plantType || '',
            'WL Species-wise Plant Count': wlSpeciesBreakdown,
            'WL Total Plant Count': w?.plantCount || '',
            'WL Implementing Agency': w?.implementingAgency || '',

            'Nala Treatment Type': n?.treatmentType || '',
            'Nala Number': n?.number || '',
            'Nala Area covered (ha)': n?.areaCoveredHa || '',
            'Nala Length (m)': n?.lengthM || '',
            'Nala Width (m)': n?.widthM || '',
            'Nala Avg Height (m)': n?.avgHeightM || '',
            'Nala Total Earthwork (m³)': n?.totalEarthworkCum || '',
            'Nala Implementing Agency': n?.implementingAgency || '',

            'Cultivable Activities': isFirst ? cultivableActs : '',
            'Cult. Irr. / Unirr.': cw?.irrigationType
              ? translateNetPlanOption(cw.irrigationType, lang)
              : '',
            'Cult. Treatment Type': cw?.treatmentType || '',
            'Cult. Bund No.': cw?.bundNo || '',
            'Cult. Number': cw?.number || '',
            'Cult. Area covered (ha)': cw?.areaCoveredHa || '',
            'Cult. Proposed Length': cw?.proposedLength || '',
            'Cult. Current Dim': cw?.currentDimensions || '',
            'Cult. Proposed Dim': cw?.proposedDimensions || '',
            'Cult. Outlet': cw?.outlet || '',
            'Cult. Name of Plant species': cwSpeciesDisplay,
            'Cult. Species-wise Count': cwSpeciesBreakdown,
            'Cult. Total No. of Plants': cw?.plantCount || '',

            'Farmer Couple Signature': isFirst ? d.signatures.farmerCouple || '' : '',
            'Technical Worker Signature': isFirst ? d.signatures.technicalWorker || '' : '',
            'Vasundhara Sevak Signature': isFirst ? d.signatures.vasundharaSevak || '' : '',
            'Community Organizer Signature': isFirst ? d.signatures.communityOrganizer || '' : '',
          },
        });
      }
    });

    return entries;
  }, [filteredRecords, lang, t]);

  const DETAILED_COLUMN_GROUPS: Array<{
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
        'Plan #',
        'Village',
        'Farmer Name',
        'Farmer Unique ID',
        'Family Unique ID',
        'Khasra No.',
        'Plan Date',
        'Month',
        'Gram Panchayat',
        'Cluster',
        'Block',
        'Tehsil',
        'District',
        'State',
        'Project',
        'Organization',
      ],
    },
    {
      groupLabel: 'Land Summary (ha)',
      headerClass: 'bg-emerald-100 text-emerald-950',
      subHeaderClass: 'bg-emerald-50 text-emerald-900',
      columns: [
        'Total Area / Kul Rakba (ha)',
        'Irrigated Land (ha)',
        'Unirrigated Land (ha)',
        'Barren / Wasteland (ha)',
        'Bushes / Scrub Land (ha)',
        'Stony Land (ha)',
        'Fodder / Pasture Area (ha)',
      ],
    },
    {
      groupLabel: 'Present Land Use — Cultivated Area',
      headerClass: 'bg-teal-100 text-teal-950',
      subHeaderClass: 'bg-teal-50 text-teal-900',
      columns: [
        'Crop Season',
        'Crop Irr. / Unirr.',
        'Crop Type',
        'Crop Area (ha)',
        'Grain Production',
        'Fodder Production',
      ],
    },
    {
      groupLabel: 'Land Capability — Irrigated',
      headerClass: 'bg-indigo-100 text-indigo-950',
      subHeaderClass: 'bg-indigo-50 text-indigo-900',
      columns: [
        'Cap. Irr. Area (ha)',
        'Cap. Irr. Slope (%)',
        'Cap. Irr. Soil Depth (cm)',
        'Cap. Irr. Soil Type',
        'Cap. Irr. Erosion',
      ],
    },
    {
      groupLabel: 'Land Capability — Unirrigated',
      headerClass: 'bg-violet-100 text-violet-950',
      subHeaderClass: 'bg-violet-50 text-violet-900',
      columns: [
        'Cap. Unirr. Area (ha)',
        'Cap. Unirr. Slope (%)',
        'Cap. Unirr. Soil Depth (cm)',
        'Cap. Unirr. Soil Type',
        'Cap. Unirr. Erosion',
      ],
    },
    {
      groupLabel: 'Land Capability — Wasteland',
      headerClass: 'bg-purple-100 text-purple-950',
      subHeaderClass: 'bg-purple-50 text-purple-900',
      columns: [
        'Cap. WL Area (ha)',
        'Cap. WL Slope (%)',
        'Cap. WL Soil Depth (cm)',
        'Cap. WL Soil Type',
        'Cap. WL Erosion',
      ],
    },
    {
      groupLabel: '1. Proposed Works on Wasteland',
      headerClass: 'bg-green-100 text-green-950',
      subHeaderClass: 'bg-green-50 text-green-900',
      columns: [
        'Wasteland Activities',
        'WL Treatment',
        'WL Area covered (ha)',
        'WL Length (m)',
        'WL Width (m)',
        'WL Height (m)',
        'WL Plant Species',
        'WL Species-wise Plant Count',
        'WL Total Plant Count',
        'WL Implementing Agency',
      ],
    },
    {
      groupLabel: '2. Drainage Line / Nala Treatment',
      headerClass: 'bg-sky-100 text-sky-950',
      subHeaderClass: 'bg-sky-50 text-sky-900',
      columns: [
        'Nala Treatment Type',
        'Nala Number',
        'Nala Area covered (ha)',
        'Nala Length (m)',
        'Nala Width (m)',
        'Nala Avg Height (m)',
        'Nala Total Earthwork (m³)',
        'Nala Implementing Agency',
      ],
    },
    {
      groupLabel: '3. Proposed Works on Cultivable Land',
      headerClass: 'bg-amber-100 text-amber-950',
      subHeaderClass: 'bg-amber-50 text-amber-900',
      columns: [
        'Cultivable Activities',
        'Cult. Irr. / Unirr.',
        'Cult. Treatment Type',
        'Cult. Bund No.',
        'Cult. Number',
        'Cult. Area covered (ha)',
        'Cult. Proposed Length',
        'Cult. Current Dim',
        'Cult. Proposed Dim',
        'Cult. Outlet',
        'Cult. Name of Plant species',
        'Cult. Species-wise Count',
        'Cult. Total No. of Plants',
      ],
    },
    {
      groupLabel: 'Signatures & Verification',
      headerClass: 'bg-slate-200 text-slate-900',
      subHeaderClass: 'bg-slate-100 text-slate-700',
      columns: [
        'Farmer Couple Signature',
        'Technical Worker Signature',
        'Vasundhara Sevak Signature',
        'Community Organizer Signature',
      ],
    },
  ];

  const handleExportDetailedNetPlansCSV = () => {
    const orderedKeys = DETAILED_COLUMN_GROUPS.flatMap((g) => g.columns);
    const rows = detailedNetPlanEntries.map((entry) => {
      const out: Record<string, string | number> = {};
      for (const key of orderedKeys) {
        out[key] = entry.cells[key] ?? '';
      }
      return out;
    });
    onExportCSV(rows, 'Form10_Net_Plans_Detailed_View');
  };

  const renderLangToggle = (variant: 'dark' | 'light' = 'dark') => (
    <div
      className={`inline-flex items-center rounded-lg border p-0.5 text-[11px] font-bold shrink-0 ${
        variant === 'dark'
          ? 'border-white/25 bg-white/10'
          : 'border-slate-200 bg-slate-100'
      }`}
      role="group"
      aria-label="Form 10 Language Switch"
      title={lang === 'hi' ? 'भाषा बदलें (EN / HI)' : 'Switch Language (EN / HI)'}
    >
      <span
        className={`pl-1.5 pr-1 ${
          variant === 'dark' ? 'text-emerald-100/80' : 'text-slate-400'
        }`}
      >
        <Languages className="w-3.5 h-3.5" />
      </span>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`px-2 py-1 rounded-md transition ${
          lang === 'en'
            ? 'bg-emerald-500 text-white shadow-xs'
            : variant === 'dark'
              ? 'text-emerald-100 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('hi')}
        aria-pressed={lang === 'hi'}
        className={`px-2 py-1 rounded-md transition ${
          lang === 'hi'
            ? 'bg-emerald-500 text-white shadow-xs'
            : variant === 'dark'
              ? 'text-emerald-100 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        HI
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      {permissionError && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">{t.syncNoticeTitle}</p>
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
                <span>{t.retrySync}</span>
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
                <h3 className="text-xl font-bold tracking-tight">{t.formTitle}</h3>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-300/30 text-[11px] font-semibold text-emerald-100">
                  {t.badge}
                </span>
                {editingId && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-[11px] font-semibold text-amber-200">
                    {t.editingBadge}
                  </span>
                )}
              </div>
              <p className="text-xs text-emerald-100/85 mt-1">
                {t.formSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {renderLangToggle('dark')}
            <DropdownManagerButton
              formTitle={t.dropdownManagerTitle}
              fields={[
                { fieldKey: 'netplan_season', label: t.ddLabels.season },
                { fieldKey: 'netplan_irrigation', label: t.ddLabels.irrigation },
                { fieldKey: 'netplan_slope', label: t.ddLabels.slope },
                { fieldKey: 'netplan_soil_depth', label: t.ddLabels.soilDepth },
                { fieldKey: 'netplan_soil_type', label: t.ddLabels.soilType },
                { fieldKey: 'netplan_erosion', label: t.ddLabels.erosion },
              ]}
            />
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.resetBtn}</span>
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
            <p className="text-[11px] font-semibold text-slate-500">{t.kpi.totalArea}</p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">
              {effectiveTotalAreaHa.toFixed(2)} <span className="text-xs font-medium text-slate-500">{t.unitHa}</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {t.kpi.irrigated} {toNum(irrigatedLandHa)} · {t.kpi.unirrigated} {toNum(unirrigatedLandHa)} · {t.kpi.wasteland} {toNum(effectiveWastelandHaStr)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-slate-500">{t.kpi.plannedWorks}</p>
            <p className="text-lg font-bold text-emerald-700 mt-0.5">
              {totalPlannedWorksCount} <span className="text-xs font-medium text-slate-500">{t.kpi.treatmentsUnit}</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">{t.kpi.plannedWorksSub}</p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-slate-500">{t.kpi.nalaEarthwork}</p>
            <p className="text-lg font-bold text-sky-700 mt-0.5">
              {totalNalaEarthworkCum.toFixed(2)} <span className="text-xs font-medium text-slate-500">{t.unitCum}</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">{t.kpi.nalaEarthworkSub}</p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-slate-500">{t.kpi.proposedPlants}</p>
            <p className="text-lg font-bold text-teal-700 mt-0.5">
              {totalProposedPlants} <span className="text-xs font-medium text-slate-500">{t.kpi.plantsUnit}</span>
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">{t.kpi.proposedPlantsSub}</p>
          </div>
        </div>

        {/* 3-Page Navigation Tabs */}
        <div className="px-6 pt-4 bg-white border-b border-slate-200 flex flex-wrap gap-2">
          {[
            {
              page: 1 as const,
              title: t.tabs.p1Title,
              subtitle: t.tabs.p1Sub,
              icon: Layers,
            },
            {
              page: 2 as const,
              title: t.tabs.p2Title,
              subtitle: t.tabs.p2Sub,
              icon: Trees,
            },
            {
              page: 3 as const,
              title: t.tabs.p3Title,
              subtitle: t.tabs.p3Sub,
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
                label={t.beneficiarySelectLabel}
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
                dateLabel={t.planDateLabel}
                requireYear
                requireMonth
                requireDate
                skipAutoSyncOnDateChange
              />

              {/* Farmer & Land Holding Header Fields */}
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-600" />
                    {t.basic.title}
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    {uniqueId
                      ? beneficiaryLandRecords.length > 0
                        ? t.basic.linkedHint(beneficiaryLandRecords.length)
                        : t.basic.noKhasraHint
                      : t.basic.defaultHint}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.basic.farmerName} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={farmerName}
                      placeholder={t.basic.farmerNamePh}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-semibold text-sm cursor-not-allowed"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.basic.familyUniqueId}
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={familyUniqueId}
                      placeholder={t.basic.autoFillPh}
                      className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50/70 text-indigo-800 font-mono font-semibold text-sm cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.basic.uniqueId} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={uniqueId}
                      placeholder={t.basic.autoFillPh}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-mono text-sm cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.basic.khasraNo}
                    </label>
                    {beneficiaryLandRecords.length > 0 ? (
                      <select
                        value={selectedLandRecordId}
                        onChange={(e) => handleKhasraSelect(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                      >
                        <option value="">{t.basic.selectKhasra}</option>
                        {beneficiaryLandRecords.map((lr) => {
                          const area =
                            toNum(lr.totalLandHoldingHa) > 0
                              ? toNum(lr.totalLandHoldingHa)
                              : toNum(lr.cultivableAreaHa);
                          return (
                            <option key={lr.id} value={lr.id}>
                              {lr.khasraNumber || t.basic.unnamedKhasra} — {area.toFixed(2)} {t.unitHa} (
                              {lr.ownershipType || t.basic.landFallback})
                            </option>
                          );
                        })}
                        {!selectedLandRecordId && khasraNo.trim() && (
                          <option value="__legacy__" disabled>
                            {khasraNo} ({t.basic.savedSuffix})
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
                            ? t.basic.khasraManualPh
                            : t.basic.selectFarmerFirstPh
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.basic.irrigatedHa}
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
                      {t.basic.unirrigatedHa}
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
                    <label className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-700 mb-1">
                      <span>{t.basic.wastelandHa}</span>
                      {isLandRecordLocked && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                          <Lock className="w-2.5 h-2.5" />
                          <span>{t.basic.lockedFromLandRecord}</span>
                        </span>
                      )}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      readOnly={isLandRecordLocked}
                      value={effectiveWastelandHaStr}
                      onChange={(e) => {
                        if (!isLandRecordLocked) setWastelandHa(e.target.value);
                      }}
                      placeholder="0.00"
                      className={`w-full px-3 py-2 rounded-lg border text-sm outline-none ${
                        isLandRecordLocked
                          ? 'border-slate-200 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed'
                          : isWastelandMismatch
                            ? 'bg-white border-rose-400 focus:ring-2 focus:ring-rose-500'
                            : 'bg-white border-slate-300 focus:ring-2 focus:ring-emerald-500'
                      }`}
                    />
                    {isWastelandMismatch && (
                      <p className="mt-1 text-[10px] font-semibold text-rose-700">
                        {t.wastelandBreakdown.mustEqualHint} ({wastelandBreakdownTotalHa.toFixed(2)}{' '}
                        / {wastelandTargetHa.toFixed(2)} {t.unitHa})
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="flex items-center justify-between gap-1 text-xs font-semibold text-emerald-800 mb-1">
                      <span>{t.basic.kulRakba}</span>
                      {isLandRecordLocked && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                          <Lock className="w-2.5 h-2.5" />
                          <span>{t.basic.lockedFromLandRecord}</span>
                        </span>
                      )}
                    </label>
                    {isLandRecordLocked ? (
                      <input
                        type="text"
                        readOnly
                        value={`${effectiveTotalAreaHa.toFixed(2)} ${t.unitHa}`}
                        className="w-full px-3 py-2 rounded-lg border border-emerald-200 bg-slate-100 text-sm font-bold text-slate-700 cursor-not-allowed outline-none"
                      />
                    ) : (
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
                          {beneficiaryLandRecords.length > 0
                            ? t.basic.selectKhasraFirst
                            : t.basic.selectRakba}
                        </option>
                        {kulRakbaOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* Section: वर्तमान में जमीन का उपयोग */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-emerald-600 pb-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      {t.cultivation.title}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {t.cultivation.subtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                    {seasonCropAreaSummaries.length === 0 ? (
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md border text-emerald-800 bg-emerald-50 border-emerald-200">
                        {t.cultivation.cropAreaBadgePrefix}: 0.00 /{' '}
                        {effectiveTotalAreaHa.toFixed(2)} {t.unitHa}
                      </span>
                    ) : (
                      seasonCropAreaSummaries.map((s) => {
                        const seasonLabel = s.rawLabel
                          ? translateNetPlanOption(s.rawLabel, lang)
                          : t.cultivation.unspecifiedSeason;
                        return (
                          <span
                            key={s.key}
                            className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
                              s.isExceeded
                                ? 'text-rose-800 bg-rose-50 border-rose-300'
                                : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            }`}
                          >
                            {seasonLabel}: {s.totalHa.toFixed(2)} /{' '}
                            {effectiveTotalAreaHa.toFixed(2)} {t.unitHa}
                          </span>
                        );
                      })
                    )}
                    <button
                      type="button"
                      onClick={addCultivationRow}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.cultivation.addRow}</span>
                    </button>
                  </div>
                </div>

                {isCultivatedAreaExceeded && (
                  <div className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 space-y-1">
                    {exceededSeasonSummaries.map((s) => {
                      const seasonLabel = s.rawLabel
                        ? translateNetPlanOption(s.rawLabel, lang)
                        : t.cultivation.unspecifiedSeason;
                      return (
                        <p key={s.key} className="flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {t.errors.cultivatedAreaExceeded(
                              seasonLabel,
                              s.totalHa.toFixed(2),
                              effectiveTotalAreaHa.toFixed(2)
                            )}
                          </span>
                        </p>
                      );
                    })}
                  </div>
                )}

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.cultivation.colSeason}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.cultivation.colIrrigation}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          <div>{t.cultivation.colCropType}</div>
                          <div className="text-[10px] font-medium text-slate-500 leading-tight mt-0.5">
                            {t.cultivation.colCropTypeRemark}
                          </div>
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.cultivation.colArea}
                        </th>
                        <th colSpan={2} className="px-3 py-1.5 text-center font-bold border-b border-r border-slate-200 bg-emerald-50/80 text-emerald-900">
                          {t.cultivation.colProduction}
                        </th>
                        <th rowSpan={2} className="px-2 py-2.5 text-center font-bold w-10">
                          {t.cultivation.colDelete}
                        </th>
                      </tr>
                      <tr className="bg-emerald-50/40 text-slate-700 border-b border-slate-200">
                        <th className="px-3 py-1.5 text-left font-semibold border-r border-slate-200">
                          {t.cultivation.colGrain}
                        </th>
                        <th className="px-3 py-1.5 text-left font-semibold border-r border-slate-200">
                          {t.cultivation.colFodder}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {netPlanData.cultivationRows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="p-2 border-r border-slate-200 min-w-[130px]">
                            <select
                              value={row.season}
                              onChange={(e) => updateCultivationRow(row.id, 'season', e.target.value)}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">{t.cultivation.selectSeason}</option>
                              {seasonOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {translateNetPlanOption(opt, lang)}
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
                                  {translateNetPlanOption(opt, lang)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[230px]">
                            <CropTypeMultiSelect
                              season={row.season}
                              value={row.cropType}
                              disabled={!row.season}
                              placeholder={t.cultivation.selectCrop}
                              disabledPlaceholder={t.cultivation.selectSeasonFirst}
                              onChange={(nextVal) =>
                                updateCultivationRow(row.id, 'cropType', nextVal)
                              }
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
                              className={`w-full px-2 py-1.5 rounded border text-xs outline-none ${
                                exceededSeasonKeys.has(normalizeSeasonBucket(row.season).key) &&
                                toNum(row.areaHa) > 0
                                  ? 'border-rose-400 bg-rose-50/40 focus:ring-1 focus:ring-rose-500'
                                  : 'border-slate-300 bg-white focus:ring-1 focus:ring-emerald-500'
                              }`}
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[120px]">
                            <input
                              type="text"
                              value={row.grainProduction}
                              onChange={(e) => updateCultivationRow(row.id, 'grainProduction', e.target.value)}
                              placeholder={t.cultivation.grainPh}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[120px]">
                            <input
                              type="text"
                              value={row.fodderProduction}
                              onChange={(e) => updateCultivationRow(row.id, 'fodderProduction', e.target.value)}
                              placeholder={t.cultivation.fodderPh}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeCultivationRow(row.id)}
                              disabled={netPlanData.cultivationRows.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title={t.cultivation.deleteRowTitle}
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
                <div
                  className={`p-4 rounded-xl border space-y-3 ${
                    isWastelandMismatch
                      ? 'border-rose-300 bg-rose-50/40'
                      : 'border-amber-200/80 bg-amber-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs font-bold text-amber-950">
                      {t.wastelandBreakdown.title}
                    </h5>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md ${
                        isWastelandMismatch
                          ? 'text-rose-800 bg-rose-100'
                          : 'text-emerald-800 bg-emerald-100'
                      }`}
                    >
                      {t.wastelandBreakdown.subtotalPrefix}: {wastelandBreakdownTotalHa.toFixed(2)}{' '}
                      / {wastelandTargetHa.toFixed(2)} {t.unitHa}
                    </span>
                  </div>
                  {isLandRecordLocked && (
                    <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.wastelandBreakdown.lockedBreakdownNote}</span>
                    </p>
                  )}
                  {isWastelandMismatch && (
                    <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t.errors.wastelandMismatch(
                          wastelandTargetHa.toFixed(2),
                          wastelandBreakdownTotalHa.toFixed(2),
                          toNum(effectiveBushesLandHaStr).toFixed(2),
                          toNum(effectiveStonyLandHaStr).toFixed(2),
                          toNum(effectiveGrazingLandHaStr).toFixed(2)
                        )}
                      </span>
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-700 mb-1">
                        <span>{t.wastelandBreakdown.bushes}</span>
                        {isLandRecordLocked && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                            <Lock className="w-2.5 h-2.5" />
                            <span>{t.basic.lockedFromLandRecord}</span>
                          </span>
                        )}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        readOnly={isLandRecordLocked}
                        value={effectiveBushesLandHaStr}
                        onChange={(e) => {
                          if (isLandRecordLocked) return;
                          setNetPlanData((prev) => ({
                            ...prev,
                            wastelandBreakdown: {
                              ...prev.wastelandBreakdown,
                              bushesLandHa: e.target.value,
                            },
                          }));
                        }}
                        placeholder="0.00"
                        className={`w-full px-3 py-2 rounded-lg border text-sm outline-none ${
                          isLandRecordLocked
                            ? 'border-slate-200 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed'
                            : 'border-slate-300 bg-white focus:ring-2 focus:ring-amber-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-700 mb-1">
                        <span>{t.wastelandBreakdown.stony}</span>
                        {isLandRecordLocked && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                            <Lock className="w-2.5 h-2.5" />
                            <span>{t.basic.lockedFromLandRecord}</span>
                          </span>
                        )}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        readOnly={isLandRecordLocked}
                        value={effectiveStonyLandHaStr}
                        onChange={(e) => {
                          if (isLandRecordLocked) return;
                          setNetPlanData((prev) => ({
                            ...prev,
                            wastelandBreakdown: {
                              ...prev.wastelandBreakdown,
                              stonyLandHa: e.target.value,
                            },
                          }));
                        }}
                        placeholder="0.00"
                        className={`w-full px-3 py-2 rounded-lg border text-sm outline-none ${
                          isLandRecordLocked
                            ? 'border-slate-200 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed'
                            : 'border-slate-300 bg-white focus:ring-2 focus:ring-amber-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-700 mb-1">
                        <span>{t.wastelandBreakdown.grazing}</span>
                        {isLandRecordLocked && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                            <Lock className="w-2.5 h-2.5" />
                            <span>{t.basic.lockedFromLandRecord}</span>
                          </span>
                        )}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        readOnly={isLandRecordLocked}
                        value={effectiveGrazingLandHaStr}
                        onChange={(e) => {
                          if (isLandRecordLocked) return;
                          setNetPlanData((prev) => ({
                            ...prev,
                            wastelandBreakdown: {
                              ...prev.wastelandBreakdown,
                              grazingLandHa: e.target.value,
                            },
                          }));
                        }}
                        placeholder="0.00"
                        className={`w-full px-3 py-2 rounded-lg border text-sm outline-none ${
                          isLandRecordLocked
                            ? 'border-slate-200 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed'
                            : 'border-slate-300 bg-white focus:ring-2 focus:ring-amber-500'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section: जमीन की क्षमता का वर्गीकरण, आवश्यक जानकारियाँ */}
              <div className="space-y-3">
                <div className="border-b-2 border-slate-800 pb-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {t.capability.title}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {t.capability.subtitle}
                  </p>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-800 text-white">
                        <th className="px-4 py-2.5 text-left font-bold w-1/4 border-r border-slate-700">
                          {t.capability.colParam}
                        </th>
                        <th className="px-4 py-2.5 text-left font-bold w-1/4 border-r border-slate-700">
                          {t.capability.colIrrigated}
                        </th>
                        <th className="px-4 py-2.5 text-left font-bold w-1/4 border-r border-slate-700">
                          {t.capability.colUnirrigated}
                        </th>
                        <th className="px-4 py-2.5 text-left font-bold w-1/4">
                          {t.capability.colWasteland}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {/* Row 1: क्षेत्र (हेक्टर) */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          {t.capability.rowArea}
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => {
                          const isLockedWastelandCell =
                            colKey === 'wasteland' && isLandRecordLocked;
                          return (
                            <td
                              key={colKey}
                              className="p-2 border-r last:border-r-0 border-slate-200 align-top"
                            >
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                readOnly={isLockedWastelandCell}
                                value={
                                  isLockedWastelandCell
                                    ? effectiveWastelandHaStr
                                    : netPlanData.landCapability[colKey].areaHa
                                }
                                onChange={(e) => {
                                  if (isLockedWastelandCell) return;
                                  updateLandCapability(colKey, 'areaHa', e.target.value);
                                }}
                                placeholder={`0.00 ${t.unitHa}`}
                                className={`w-full px-2.5 py-1.5 rounded border text-xs outline-none ${
                                  isLockedWastelandCell
                                    ? 'border-slate-200 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed'
                                    : 'border-slate-300 bg-white focus:ring-1 focus:ring-emerald-500'
                                }`}
                              />
                              {isLockedWastelandCell && (
                                <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                                  <Lock className="w-2.5 h-2.5 shrink-0" />
                                  <span>{t.basic.lockedFromLandRecord}</span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>

                      {/* Row 2: ढलान (%) */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          <div>{t.capability.rowSlope}</div>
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
                              <option value="">{t.capability.selectPh}</option>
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
                          <div>{t.capability.rowSoilDepth}</div>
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
                              <option value="">{t.capability.selectPh}</option>
                              {soilDepthOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt} {t.unitCm}
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      </tr>

                      {/* Row 4: मिट्टी के प्रकार */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          <div>{t.capability.rowSoilType}</div>
                          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                            {t.capability.rowSoilTypeHint}
                          </div>
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => (
                          <td key={colKey} className="p-2 border-r last:border-r-0 border-slate-200">
                            <select
                              value={netPlanData.landCapability[colKey].soilType}
                              onChange={(e) => updateLandCapability(colKey, 'soilType', e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">{t.capability.selectPh}</option>
                              {soilTypeOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {translateNetPlanOption(opt, lang)}
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      </tr>

                      {/* Row 5: कटाव की स्थिति */}
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                          <div>{t.capability.rowErosion}</div>
                          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                            {t.capability.rowErosionHint}
                          </div>
                        </td>
                        {(['irrigated', 'unirrigated', 'wasteland'] as const).map((colKey) => (
                          <td key={colKey} className="p-2 border-r last:border-r-0 border-slate-200">
                            <select
                              value={netPlanData.landCapability[colKey].erosionStatus}
                              onChange={(e) => updateLandCapability(colKey, 'erosionStatus', e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">{t.capability.selectPh}</option>
                              {erosionOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {translateNetPlanOption(opt, lang)}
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
                    {t.page2.bannerTitle}
                  </h4>
                  <p className="text-[11px] text-teal-800">
                    {t.page2.bannerSub}
                  </p>
                </div>
              </div>

              {/* 1. बंजर भूमि पर होने वाले कार्य */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-emerald-600 pb-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {t.page2.wastelandTitle}
                  </h4>
                  <button
                    type="button"
                    onClick={addWastelandWorkRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.page2.addTreatment}</span>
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
                        <span className="text-xs">{t.page2.activities[item.key]}</span>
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
                          {t.page2.colSr}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colTreatment}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colAreaCoveredHa}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colLength}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colWidth}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colHeight}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colPlantType}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colPlantCount}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colImplementingAgency}
                        </th>
                        <th className="px-2 py-2.5 text-center font-bold w-10">{t.page2.colDelete}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {netPlanData.wastelandWorks.map((row, index) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 text-center font-bold text-slate-500 border-r border-slate-200">
                            {index + 1}
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[200px]">
                            <TreatmentSingleSelect
                              fieldKey="netplan_wasteland_treatment"
                              defaultOptions={WASTELAND_TREATMENT_OPTIONS}
                              value={row.treatment}
                              placeholder={t.page2.treatmentPh}
                              accent="emerald"
                              onChange={(val) => updateWastelandWorkRow(row.id, 'treatment', val)}
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[115px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.areaCoveredHa || ''}
                              onChange={(e) =>
                                updateWastelandWorkRow(row.id, 'areaCoveredHa', e.target.value)
                              }
                              placeholder="0.00"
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
                          <td className="p-2 border-r border-slate-200 min-w-[200px]">
                            {wastelandSpeciesSources.length > 0 ? (
                              <SpeciesMultiSelect
                                sources={wastelandSpeciesSources}
                                value={row.plantType}
                                placeholder={t.page2.plantTypePh}
                                onChange={(nextVal) =>
                                  updateWastelandSpeciesSelection(row.id, nextVal)
                                }
                              />
                            ) : (
                              <input
                                type="text"
                                value={row.plantType}
                                onChange={(e) =>
                                  updateWastelandWorkRow(row.id, 'plantType', e.target.value)
                                }
                                placeholder={t.page2.plantTypePh}
                                className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                              />
                            )}
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[165px]">
                            {wastelandSpeciesSources.length > 0 ? (
                              <PerSpeciesCountInputs
                                speciesList={parseCropTypes(row.plantType)}
                                speciesCounts={getEffectiveSpeciesCounts(
                                  parseCropTypes(row.plantType),
                                  row.speciesCounts,
                                  row.plantCount
                                )}
                                totalValue={row.plantCount}
                                onChangeSpeciesCount={(sp, count) =>
                                  updateWastelandSpeciesCount(row.id, sp, count)
                                }
                                onChangeFallbackTotal={(count) =>
                                  updateWastelandWorkRow(row.id, 'plantCount', count)
                                }
                              />
                            ) : (
                              <input
                                type="number"
                                min="0"
                                value={row.plantCount}
                                onChange={(e) =>
                                  updateWastelandWorkRow(row.id, 'plantCount', e.target.value)
                                }
                                placeholder="0"
                                className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                              />
                            )}
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[230px]">
                            <TreatmentSingleSelect
                              fieldKey="netplan_implementing_agency"
                              defaultOptions={IMPLEMENTING_AGENCY_OPTIONS}
                              value={row.implementingAgency || ''}
                              placeholder={t.page2.implementingAgencyPh}
                              accent="emerald"
                              onChange={(val) =>
                                updateWastelandWorkRow(row.id, 'implementingAgency', val)
                              }
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeWastelandWorkRow(row.id)}
                              disabled={netPlanData.wastelandWorks.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title={t.cultivation.deleteRowTitle}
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
                      {t.page2.nalaTitle}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {t.page2.nalaSub}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addNalaWorkRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.page2.addNalaTreatment}</span>
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th className="px-3 py-2.5 text-center font-bold border-r border-slate-200 w-12">
                          {t.page2.colSr}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.nalaColType}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colNumber}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colAreaCoveredHa}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colLength}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colWidth}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.nalaColAvgHeight}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200 bg-sky-50/70 text-sky-900">
                          {t.page2.nalaColEarthwork}
                        </th>
                        <th className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colImplementingAgency}
                        </th>
                        <th className="px-2 py-2.5 text-center font-bold w-10">{t.page2.colDelete}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {netPlanData.nalaWorks.map((row, index) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 text-center font-bold text-slate-500 border-r border-slate-200">
                            {index + 1}
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[210px]">
                            <TreatmentSingleSelect
                              fieldKey="netplan_nala_treatment"
                              defaultOptions={NALA_TREATMENT_OPTIONS}
                              value={row.treatmentType}
                              placeholder={t.page2.nalaTypePh}
                              accent="sky"
                              onChange={(val) => updateNalaWorkRow(row.id, 'treatmentType', val)}
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[85px]">
                            <input
                              type="number"
                              step="1"
                              min="0"
                              value={row.number || ''}
                              onChange={(e) => updateNalaWorkRow(row.id, 'number', e.target.value)}
                              placeholder="0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-sky-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[115px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.areaCoveredHa || ''}
                              onChange={(e) =>
                                updateNalaWorkRow(row.id, 'areaCoveredHa', e.target.value)
                              }
                              placeholder="0.00"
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
                          <td className="p-2 border-r border-slate-200 min-w-[230px]">
                            <TreatmentSingleSelect
                              fieldKey="netplan_implementing_agency"
                              defaultOptions={IMPLEMENTING_AGENCY_OPTIONS}
                              value={row.implementingAgency || ''}
                              placeholder={t.page2.implementingAgencyPh}
                              accent="sky"
                              onChange={(val) =>
                                updateNalaWorkRow(row.id, 'implementingAgency', val)
                              }
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeNalaWorkRow(row.id)}
                              disabled={netPlanData.nalaWorks.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title={t.cultivation.deleteRowTitle}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-sky-50 border-t border-sky-200 font-bold text-sky-950">
                        <td colSpan={7} className="px-4 py-2 text-right">
                          {t.page2.nalaTotalFooter}
                        </td>
                        <td className="px-3 py-2 text-left">{totalNalaEarthworkCum.toFixed(2)} {t.unitCum}</td>
                        <td />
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
                      {t.page3.title}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {t.page3.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCultivableWorkRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.page3.addTreatment}</span>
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
                        <span className="text-xs">{t.page3.activities[item.key]}</span>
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
                          {t.page3.colIrrType}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page3.colTreatmentType}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page3.colBundNo}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colNumber}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page2.colAreaCoveredHa}
                        </th>
                        <th
                          colSpan={4}
                          className="px-3 py-1.5 text-center font-bold border-b border-r border-slate-200 bg-emerald-50/80 text-emerald-900"
                        >
                          {t.page3.colMeasurements}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page3.colPlantSpeciesName}
                        </th>
                        <th rowSpan={2} className="px-3 py-2.5 text-left font-bold border-r border-slate-200">
                          {t.page3.colNoOfPlants}
                        </th>
                        <th rowSpan={2} className="px-2 py-2.5 text-center font-bold w-10">
                          {t.page3.colDelete}
                        </th>
                      </tr>
                      <tr className="bg-emerald-50/40 text-slate-700 border-b border-slate-200">
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          {t.page3.colProposedLen}
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          {t.page3.colCurrentDim}
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          {t.page3.colProposedDim}
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold border-r border-slate-200">
                          {t.page3.colOutlet}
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
                              <option value="सिंचित">{translateNetPlanOption('सिंचित', lang)}</option>
                              <option value="असिंचित">{translateNetPlanOption('असिंचित', lang)}</option>
                              <option value="दोनों">{translateNetPlanOption('दोनों', lang)}</option>
                            </select>
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[200px]">
                            <TreatmentSingleSelect
                              fieldKey="netplan_cultivable_treatment"
                              defaultOptions={CULTIVABLE_TREATMENT_OPTIONS}
                              value={row.treatmentType}
                              placeholder={t.page3.treatmentPh}
                              accent="emerald"
                              onChange={(val) =>
                                updateCultivableWorkRow(row.id, 'treatmentType', val)
                              }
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
                          <td className="p-2 border-r border-slate-200 min-w-[85px]">
                            <input
                              type="number"
                              step="1"
                              min="0"
                              value={row.number || ''}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'number', e.target.value)
                              }
                              placeholder="0"
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[115px]">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.areaCoveredHa || ''}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'areaCoveredHa', e.target.value)
                              }
                              placeholder="0.00"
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
                              placeholder={t.unitMeter}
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
                              placeholder={t.page3.dimPh}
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
                              placeholder={t.page3.dimPh}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[130px]">
                            <select
                              value={row.outlet}
                              onChange={(e) =>
                                updateCultivableWorkRow(row.id, 'outlet', e.target.value)
                              }
                              className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                            >
                              <option value="">{t.page3.outletPh}</option>
                              {row.outlet &&
                                !OUTLET_OPTIONS.some(
                                  (opt) => opt.toLowerCase() === row.outlet.trim().toLowerCase()
                                ) && <option value={row.outlet}>{row.outlet}</option>}
                              {OUTLET_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[200px]">
                            {cultivableSpeciesSources.length > 0 ? (
                              <SpeciesMultiSelect
                                sources={cultivableSpeciesSources}
                                value={row.plantSpeciesName ?? ''}
                                placeholder={t.page3.plantSpeciesPh}
                                onChange={(nextVal) =>
                                  updateCultivableSpeciesSelection(row.id, nextVal)
                                }
                              />
                            ) : (
                              <input
                                type="text"
                                value={row.plantSpeciesName ?? ''}
                                onChange={(e) =>
                                  updateCultivableWorkRow(row.id, 'plantSpeciesName', e.target.value)
                                }
                                placeholder={t.page3.plantSpeciesPh}
                                className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                              />
                            )}
                          </td>
                          <td className="p-2 border-r border-slate-200 min-w-[165px]">
                            {cultivableSpeciesSources.length > 0 ? (
                              <PerSpeciesCountInputs
                                speciesList={parseCropTypes(row.plantSpeciesName)}
                                speciesCounts={getEffectiveSpeciesCounts(
                                  parseCropTypes(row.plantSpeciesName),
                                  row.speciesCounts,
                                  row.plantCount
                                )}
                                totalValue={row.plantCount ?? ''}
                                onChangeSpeciesCount={(sp, count) =>
                                  updateCultivableSpeciesCount(row.id, sp, count)
                                }
                                onChangeFallbackTotal={(count) =>
                                  updateCultivableWorkRow(row.id, 'plantCount', count)
                                }
                              />
                            ) : (
                              <input
                                type="number"
                                step="1"
                                min="0"
                                value={row.plantCount ?? ''}
                                onChange={(e) =>
                                  updateCultivableWorkRow(row.id, 'plantCount', e.target.value)
                                }
                                placeholder="0"
                                className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs focus:ring-1 focus:ring-emerald-500 outline-none"
                              />
                            )}
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeCultivableWorkRow(row.id)}
                              disabled={netPlanData.cultivableWorks.length <= 1}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition"
                              title={t.cultivation.deleteRowTitle}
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
                  {t.page3.motto}
                </p>
              </div>

              {/* Signatures Section */}
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                <h4 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2">
                  {t.page3.signaturesTitle}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.page3.sigFarmer}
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
                      placeholder={t.page3.sigFarmerPh}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.page3.sigTech}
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
                      placeholder={t.page3.sigTechPh}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.page3.sigVasundhara}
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
                      placeholder={t.page3.sigVasundharaPh}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.page3.sigCommunity}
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
                      placeholder={t.page3.sigCommunityPh}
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
                  <span>{t.nav.prevPage}</span>
                </button>
              )}
              {activePage < 3 && (
                <button
                  type="button"
                  onClick={() => setActivePage((p) => (p === 1 ? 2 : 3))}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <span>{t.nav.nextPage(activePage + 1)}</span>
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
                  {t.nav.cancelEdit}
                </button>
              )}
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>
                  {editingId ? t.nav.updateBtn : t.nav.saveBtn}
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
              {t.registry.title}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {registryViewMode === 'detailed'
                ? t.registry.detailedRowsNote(filteredRecords.length, detailedNetPlanEntries.length)
                : t.registry.subtitle(filteredRecords.length)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hideEntryForm && renderLangToggle('light')}

            {/* Summary / Detailed View Switch */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-semibold"
              role="group"
              aria-label="Saved Net Plans View Mode"
            >
              <button
                type="button"
                onClick={() => setRegistryViewMode('summary')}
                aria-pressed={registryViewMode === 'summary'}
                className={`px-2.5 py-1 rounded-md transition flex items-center gap-1.5 ${
                  registryViewMode === 'summary'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t.registry.summaryView}</span>
              </button>
              <button
                type="button"
                onClick={() => setRegistryViewMode('detailed')}
                aria-pressed={registryViewMode === 'detailed'}
                className={`px-2.5 py-1 rounded-md transition flex items-center gap-1.5 ${
                  registryViewMode === 'detailed'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>{t.registry.detailedView}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.registry.searchPh}
                  className="pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 outline-none w-52"
                />
              </div>
            </div>

            <select
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="ALL">{t.registry.allVillages}</option>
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
              onClick={
                registryViewMode === 'detailed'
                  ? handleExportDetailedNetPlansCSV
                  : handleExportNetPlansCSV
              }
              disabled={filteredRecords.length === 0}
              className={`px-3 py-1.5 rounded-lg disabled:opacity-40 text-white text-xs font-semibold transition flex items-center gap-1.5 ${
                registryViewMode === 'detailed'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-slate-800 hover:bg-slate-900'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {registryViewMode === 'detailed'
                  ? t.registry.exportDetailedCsv
                  : t.registry.exportCsv}
              </span>
            </button>
          </div>
        </div>

        {registryViewMode === 'detailed' ? (
          <div className="overflow-x-auto max-h-[68vh]">
            <table className="w-max min-w-full text-[11px] text-left border-collapse">
              <thead className="sticky top-0 z-20">
                <tr>
                  {DETAILED_COLUMN_GROUPS.map((group) => (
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
                    {t.registry.colActions}
                  </th>
                </tr>
                <tr>
                  {DETAILED_COLUMN_GROUPS.flatMap((group) =>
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
                {detailedNetPlanEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        DETAILED_COLUMN_GROUPS.reduce((sum, g) => sum + g.columns.length, 0) + 1
                      }
                      className="px-6 py-10 text-center text-slate-500 text-xs"
                    >
                      {t.registry.empty}
                    </td>
                  </tr>
                ) : (
                  detailedNetPlanEntries.map((entry) => {
                    const rec = entry.record;
                    return (
                      <tr
                        key={entry.key}
                        className={`hover:bg-emerald-50/40 transition-colors ${
                          entry.isFirstRowOfPlan
                            ? 'bg-white border-t-2 border-slate-300'
                            : 'bg-slate-50/40'
                        }`}
                      >
                        {DETAILED_COLUMN_GROUPS.flatMap((group) =>
                          group.columns.map((col) => {
                            const val = entry.cells[col];
                            const isEmpty = val === '' || val === null || val === undefined;
                            return (
                              <td
                                key={col}
                                className={`px-2.5 py-2 border-r border-slate-200 whitespace-nowrap ${
                                  col === 'Farmer Name' || col === 'Village'
                                    ? 'font-semibold text-slate-900'
                                    : col === 'Total Area / Kul Rakba (ha)'
                                      ? 'font-bold text-emerald-700'
                                      : 'text-slate-700'
                                }`}
                              >
                                {isEmpty ? <span className="text-slate-300">—</span> : String(val)}
                              </td>
                            );
                          })
                        )}
                        <td className="px-2 py-1.5 text-center border-l border-slate-200 bg-white sticky right-0 z-10 whitespace-nowrap">
                          {entry.isFirstRowOfPlan ? (
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => setViewingRecord(rec)}
                                className="p-1 rounded text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                                title={t.registry.viewTitle}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLoadForEdit(rec)}
                                className="p-1 rounded text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition"
                                title={t.registry.editTitle}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDelete(rec)}
                                className="p-1 rounded text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition inline-flex items-center gap-0.5"
                                title={`${t.registry.deleteTitle} (Arithmetic CAPTCHA Protected)`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <CaptchaLockIndicator size="xs" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-300">↳</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-4 py-3 font-bold">{t.registry.colVillageDate}</th>
                <th className="px-4 py-3 font-bold">{t.registry.colFarmerKhasra}</th>
                <th className="px-4 py-3 font-bold">{t.registry.colTotalArea}</th>
                <th className="px-4 py-3 font-bold">{t.registry.colLandBreakdown}</th>
                <th className="px-4 py-3 font-bold">{t.registry.colWorksSummary}</th>
                <th className="px-4 py-3 font-bold text-right">{t.registry.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                    {t.registry.empty}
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
                          {t.registry.khasraLabel}: <span className="font-medium text-slate-700">{rec.khasraNo || '—'}</span>
                          {data.familyUniqueId ? ` · Family ID: ${data.familyUniqueId}` : ''}
                          {rec.uniqueId ? ` · ID: ${rec.uniqueId}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {Number(rec.totalAreaHa || 0).toFixed(2)} {t.unitHa}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <span>{t.registry.irrigatedShort}: {Number(rec.irrigatedLandHa || 0).toFixed(2)}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span>{t.registry.unirrigatedShort}: {Number(rec.unirrigatedLandHa || 0).toFixed(2)}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span>{t.registry.wastelandShort}: {Number(rec.wastelandHa || 0).toFixed(2)}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold">
                            {t.registry.badgeWasteland}: {wCount}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold">
                            {t.registry.badgeNala}: {nCount} ({earthwork.toFixed(1)} {t.unitCum})
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                            {t.registry.badgeCultivable}: {cCount}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingRecord(rec)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                            title={t.registry.viewTitle}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLoadForEdit(rec)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition"
                            title={t.registry.editTitle}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(rec)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition inline-flex items-center gap-0.5"
                            title={`${t.registry.deleteTitle} (Arithmetic CAPTCHA Protected)`}
                          >
                            <Trash2 className="w-4 h-4" />
                            <CaptchaLockIndicator size="xs" />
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
        )}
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
                    {t.modal.heading} — {viewingRecord.farmerName} ({viewingRecord.village})
                  </h4>
                  <p className="text-xs text-emerald-200 mt-0.5">
                    {d.familyUniqueId ? `Family ID: ${d.familyUniqueId} · ` : ''}{t.modal.khasraPrefix}: {viewingRecord.khasraNo || '—'} · {t.modal.datePrefix}: {viewingRecord.planDate || '—'} · {t.modal.totalAreaPrefix}: {Number(viewingRecord.totalAreaHa || 0).toFixed(2)} {t.unitHa}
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
                    <div className="text-[10px] text-slate-500 font-semibold">{t.modal.summaryTotal}</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{viewingRecord.totalAreaHa} {t.unitHa}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-[10px] text-emerald-700 font-semibold">{t.modal.summaryIrrigated}</div>
                    <div className="text-sm font-bold text-emerald-900 mt-0.5">{viewingRecord.irrigatedLandHa} {t.unitHa}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-[10px] text-amber-700 font-semibold">{t.modal.summaryUnirrigated}</div>
                    <div className="text-sm font-bold text-amber-900 mt-0.5">{viewingRecord.unirrigatedLandHa} {t.unitHa}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                    <div className="text-[10px] text-rose-700 font-semibold">{t.modal.summaryWasteland}</div>
                    <div className="text-sm font-bold text-rose-900 mt-0.5">{viewingRecord.wastelandHa} {t.unitHa}</div>
                  </div>
                </div>

                {/* Page 1: Cultivation & Land Capability */}
                <div>
                  <h5 className="font-bold text-slate-800 mb-2">{t.modal.sec1Title}</h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">{t.cultivation.colSeason}</th>
                          <th className="px-3 py-2 text-left">{t.modal.colIrrShort}</th>
                          <th className="px-3 py-2 text-left">{t.cultivation.colCropType}</th>
                          <th className="px-3 py-2 text-left">{t.cultivation.colArea}</th>
                          <th className="px-3 py-2 text-left">{t.cultivation.colGrain}</th>
                          <th className="px-3 py-2 text-left">{t.cultivation.colFodder}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.cultivationRows.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{r.season ? translateNetPlanOption(r.season, lang) : '—'}</td>
                            <td className="px-3 py-1.5">{r.irrigationType ? translateNetPlanOption(r.irrigationType, lang) : '—'}</td>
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
                    <strong>{t.modal.wastelandDetailLabel}</strong> {t.modal.grazingShort}: {d.wastelandBreakdown.grazingLandHa || '0'} {t.unitHa} · {t.modal.bushesShort}:{' '}
                    {d.wastelandBreakdown.bushesLandHa || '0'} {t.unitHa} · {t.modal.stonyShort}: {d.wastelandBreakdown.stonyLandHa || '0'} {t.unitHa}
                  </div>
                </div>

                <div>
                  <h5 className="font-bold text-slate-800 mb-2">{t.modal.capTitle}</h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">{t.modal.capParam}</th>
                          <th className="px-3 py-2 text-left">{t.capability.colIrrigated}</th>
                          <th className="px-3 py-2 text-left">{t.capability.colUnirrigated}</th>
                          <th className="px-3 py-2 text-left">{t.capability.colWasteland}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">{t.capability.rowArea}</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.areaHa || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.areaHa || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.areaHa || '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">{t.capability.rowSlope}</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.slopePct || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.slopePct || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.slopePct || '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">{t.capability.rowSoilDepth}</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.soilDepthCm || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.soilDepthCm || '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.soilDepthCm || '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">{t.capability.rowSoilType}</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.soilType ? translateNetPlanOption(d.landCapability.irrigated.soilType, lang) : '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.soilType ? translateNetPlanOption(d.landCapability.unirrigated.soilType, lang) : '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.soilType ? translateNetPlanOption(d.landCapability.wasteland.soilType, lang) : '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-semibold">{t.capability.rowErosion}</td>
                          <td className="px-3 py-1.5">{d.landCapability.irrigated.erosionStatus ? translateNetPlanOption(d.landCapability.irrigated.erosionStatus, lang) : '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.unirrigated.erosionStatus ? translateNetPlanOption(d.landCapability.unirrigated.erosionStatus, lang) : '—'}</td>
                          <td className="px-3 py-1.5">{d.landCapability.wasteland.erosionStatus ? translateNetPlanOption(d.landCapability.wasteland.erosionStatus, lang) : '—'}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Page 2: Wasteland & Nala Works */}
                <div className="space-y-3">
                  <h5 className="font-bold text-slate-800">
                    {t.modal.wastelandWorksTitle} ({WASTELAND_ACTIVITY_ITEMS.filter((i) => d.wastelandActivities[i.key]).map((i) => t.page2.activities[i.key]).join(', ') || t.modal.noneSelected})
                  </h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">{t.page2.colSr}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colTreatment}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colAreaCoveredHa}</th>
                          <th className="px-3 py-2 text-left">{t.modal.dimsLabel}</th>
                          <th className="px-3 py-2 text-left">{t.modal.plantsLabel}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colImplementingAgency}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.wastelandWorks.map((r, idx) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{idx + 1}</td>
                            <td className="px-3 py-1.5">{r.treatment || '—'}</td>
                            <td className="px-3 py-1.5">{r.areaCoveredHa || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.lengthM || '0'} × {r.widthM || '0'} × {r.heightM || '0'}
                            </td>
                            <td className="px-3 py-1.5">
                              {formatSpeciesCountsList(r.plantType, r.speciesCounts) ||
                                `${r.plantCount || '0'} (${r.plantType || '—'})`}
                            </td>
                            <td className="px-3 py-1.5">{r.implementingAgency || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <h5 className="font-bold text-slate-800 pt-1">{t.modal.nalaWorksTitle}</h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">{t.page2.colSr}</th>
                          <th className="px-3 py-2 text-left">{t.page2.nalaColType}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colNumber}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colAreaCoveredHa}</th>
                          <th className="px-3 py-2 text-left">{t.modal.nalaDimsLabel}</th>
                          <th className="px-3 py-2 text-left">{t.modal.nalaEarthworkLabel}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colImplementingAgency}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.nalaWorks.map((r, idx) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{idx + 1}</td>
                            <td className="px-3 py-1.5">{r.treatmentType || '—'}</td>
                            <td className="px-3 py-1.5">{r.number || '—'}</td>
                            <td className="px-3 py-1.5">{r.areaCoveredHa || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.lengthM || '0'} × {r.widthM || '0'} × {r.avgHeightM || '0'}
                            </td>
                            <td className="px-3 py-1.5 font-semibold text-sky-800">
                              {r.totalEarthworkCum || '0'} {t.unitCum}
                            </td>
                            <td className="px-3 py-1.5">{r.implementingAgency || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Page 3: Cultivable Works & Signatures */}
                <div className="space-y-3">
                  <h5 className="font-bold text-slate-800">
                    {t.modal.cultivableWorksTitle} ({CULTIVABLE_ACTIVITY_ITEMS.filter((i) => d.cultivableActivities[i.key]).map((i) => t.page3.activities[i.key]).join(', ') || t.modal.noneSelected})
                  </h5>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 text-left">{t.modal.colIrrShort}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colTreatment}</th>
                          <th className="px-3 py-2 text-left">{t.modal.colBundShort}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colNumber}</th>
                          <th className="px-3 py-2 text-left">{t.page2.colAreaCoveredHa}</th>
                          <th className="px-3 py-2 text-left">{t.modal.colPropLenShort}</th>
                          <th className="px-3 py-2 text-left">{t.modal.colCurPropDimShort}</th>
                          <th className="px-3 py-2 text-left">{t.page3.colOutlet}</th>
                          <th className="px-3 py-2 text-left">{t.page3.colPlantSpeciesName}</th>
                          <th className="px-3 py-2 text-left">{t.page3.colNoOfPlants}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {d.cultivableWorks.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5">{r.irrigationType ? translateNetPlanOption(r.irrigationType, lang) : '—'}</td>
                            <td className="px-3 py-1.5">{r.treatmentType || '—'}</td>
                            <td className="px-3 py-1.5">{r.bundNo || '—'}</td>
                            <td className="px-3 py-1.5">{r.number || '—'}</td>
                            <td className="px-3 py-1.5">{r.areaCoveredHa || '—'}</td>
                            <td className="px-3 py-1.5">{r.proposedLength || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.currentDimensions || '—'} / {r.proposedDimensions || '—'}
                            </td>
                            <td className="px-3 py-1.5">{r.outlet || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.plantSpeciesName || (!r.plantCount && r.plantTypeAndCount ? r.plantTypeAndCount : '—')}
                            </td>
                            <td className="px-3 py-1.5">
                              {formatSpeciesCountsList(r.plantSpeciesName, r.speciesCounts) ||
                                r.plantCount ||
                                '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <span className="text-[10px] text-slate-500 block">{t.modal.sigFarmer}</span>
                      <span className="font-bold text-slate-800">{d.signatures.farmerCouple || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">{t.modal.sigTech}</span>
                      <span className="font-bold text-slate-800">{d.signatures.technicalWorker || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">{t.modal.sigVasundhara}</span>
                      <span className="font-bold text-slate-800">{d.signatures.vasundharaSevak || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">{t.modal.sigCommunity}</span>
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
                  <span>{t.modal.editBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingRecord(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                >
                  {t.modal.closeBtn}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Arithmetic CAPTCHA Protected Delete Confirmation Modal */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(pendingDelete)}
        title={t.deleteModal.title}
        itemLabel={
          pendingDelete
            ? `${pendingDelete.farmerName} — ${pendingDelete.village}`
            : ''
        }
        itemSublabel={
          pendingDelete
            ? `${t.registry.khasraLabel}: ${pendingDelete.khasraNo || '—'}${
                pendingDelete.planDate ? ` · ${t.modal.datePrefix}: ${pendingDelete.planDate}` : ''
              } · ${t.modal.summaryTotal}: ${Number(pendingDelete.totalAreaHa || 0).toFixed(2)} ${t.unitHa}`
            : undefined
        }
        warningMessage={
          pendingDelete
            ? t.deleteModal.confirmBody(
                pendingDelete.farmerName,
                pendingDelete.village,
                pendingDelete.khasraNo || '—'
              )
            : undefined
        }
        confirmButtonLabel={t.deleteModal.confirmBtn}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          if (editingId === id) resetForm();
          await Promise.resolve(onDelete(id));
        }}
      />
    </div>
  );
}
