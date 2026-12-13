/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Beneficiary,
  CropRotationFormData,
  Form1CRAActivity,
  LandRecord,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { sameGeo } from '../lib/geoHierarchy';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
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
  ALL_ROTATION_CROPS,
  BIO_INPUT_PRACTICE_OPTIONS,
  CRA_THEME_LABEL,
  CROP_ROTATION_FORM_KEY,
  CROP_ROTATION_FORM_LABEL,
  CROP_ROTATION_SEASONS,
  CropRotationSeason,
  IRRIGATION_AVAILABILITY_OPTIONS,
  IRRIGATION_SOURCE_OPTIONS,
  PRIMARY_OBJECTIVE_OPTIONS,
  SEASON_CROPS_MAP,
} from '../data/dynamicFormConsole';
import {
  downloadTempFormAttachment,
  formatFileSize,
  parseTempFormAttachment,
  readAndOptimizePhotoFile,
  serializeTempFormAttachment,
  TempFormAttachmentPayload,
} from '../utils/tempFormAttachments';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  Crosshair,
  Download,
  Droplets,
  Edit2,
  Eye,
  Filter,
  Image as ImageIcon,
  Info,
  Leaf,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

interface CropRotationPracticesFormProps {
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

interface MultiSelectDropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  fieldKey?: string;
  badgeText?: string;
  required?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  exclusiveOption?: string;
  searchable?: boolean;
}

function MultiSelectDropdown({
  label,
  options,
  selected,
  onChange,
  fieldKey,
  badgeText,
  required = false,
  placeholder = '-- Select options --',
  searchPlaceholder,
  exclusiveOption,
  searchable = true,
}: MultiSelectDropdownProps) {
  const {
    getOptions,
    getCustomOptionsForField,
    canManageDropdowns,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [newOptionText, setNewOptionText] = useState('');
  const [savingOpt, setSavingOpt] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const mergedOptions = useMemo(() => {
    const base = fieldKey ? getOptions(fieldKey, options) : options;
    const extraSelected = selected.filter(
      (s) => !base.some((b) => b.toLowerCase() === s.toLowerCase())
    );
    return [...extraSelected, ...base];
  }, [fieldKey, getOptions, options, selected]);

  const customFieldOptions = useMemo(
    () => (fieldKey ? getCustomOptionsForField(fieldKey) : []),
    [fieldKey, getCustomOptionsForField]
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mergedOptions;
    return mergedOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [mergedOptions, search]);

  const toggleOption = (opt: string) => {
    const exists = selected.includes(opt);
    if (exists) {
      onChange(selected.filter((x) => x !== opt));
      return;
    }
    if (exclusiveOption) {
      if (opt === exclusiveOption) {
        onChange([exclusiveOption]);
        return;
      }
      onChange([...selected.filter((x) => x !== exclusiveOption), opt]);
      return;
    }
    onChange([...selected, opt]);
  };

  const handleSaveNewOption = async () => {
    if (!fieldKey || savingOpt) return;
    const clean = newOptionText.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    setSavingOpt(true);
    try {
      const ok = await addDropdownOption(fieldKey, clean);
      if (ok) {
        const matchedExisting = mergedOptions.find(
          (o) => o.toLowerCase() === clean.toLowerCase()
        );
        const valueToSelect = matchedExisting || clean;
        if (!selected.some((s) => s.toLowerCase() === valueToSelect.toLowerCase())) {
          if (exclusiveOption) {
            if (valueToSelect === exclusiveOption) {
              onChange([exclusiveOption]);
            } else {
              onChange([...selected.filter((x) => x !== exclusiveOption), valueToSelect]);
            }
          } else {
            onChange([...selected, valueToSelect]);
          }
        }
        setNewOptionText('');
        setAdding(false);
      }
    } finally {
      setSavingOpt(false);
    }
  };

  const handleRemoveCustomOption = async (id: string, optValue: string) => {
    await removeDropdownOption(id);
    if (selected.some((s) => s.trim().toLowerCase() === optValue.trim().toLowerCase())) {
      onChange(selected.filter((s) => s.trim().toLowerCase() !== optValue.trim().toLowerCase()));
    }
  };

  const showSearch = searchable || mergedOptions.length > 6;

  return (
    <div ref={wrapperRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-xs font-semibold text-slate-700">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        <div className="flex items-center gap-2 shrink-0">
          {badgeText && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
              {badgeText}
            </span>
          )}
          {fieldKey && canManageDropdowns && (
            <button
              type="button"
              onClick={() => setAdding((prev) => !prev)}
              className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-0.5 shrink-0"
              title={`Add or remove options for ${label} (Admin / PM / State Incharge)`}
            >
              <Plus className="w-3 h-3" />
              <span>{adding ? 'Close' : 'Add Option'}</span>
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs text-left bg-white hover:bg-slate-50 flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-teal-500"
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          {selected.length === 0 ? (
            <span className="text-slate-400">{placeholder}</span>
          ) : (
            selected.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200"
              >
                <span>{item}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    toggleOption(item);
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      ev.stopPropagation();
                      toggleOption(item);
                    }
                  }}
                  className="hover:text-rose-600 cursor-pointer"
                  aria-label={`Remove ${item}`}
                >
                  <X className="w-3 h-3" />
                </span>
              </span>
            ))
          )}
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${
            open ? 'rotate-180 text-teal-600' : ''
          }`}
        />
      </button>

      {adding && fieldKey && canManageDropdowns && (
        <div className="mt-1.5 space-y-2 p-2.5 bg-blue-50/80 border border-blue-200 rounded-lg">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newOptionText}
              onChange={(e) => setNewOptionText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveNewOption();
                }
              }}
              placeholder={`New ${label} value...`}
              className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-blue-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              autoFocus
            />
            <button
              type="button"
              disabled={savingOpt || !newOptionText.trim()}
              onClick={() => void handleSaveNewOption()}
              className="px-2 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <Check className="w-3 h-3" />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setNewOptionText('');
              }}
              className="p-1 text-slate-500 hover:text-slate-800 rounded"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {customFieldOptions.length > 0 && (
            <div className="pt-1 border-t border-blue-200/70 max-h-28 overflow-y-auto space-y-1">
              {customFieldOptions.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-2 py-1 bg-white/90 rounded border border-blue-100 text-[11px]"
                >
                  <span className="truncate text-slate-700 font-medium">{item.value}</span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveCustomOption(item.id, item.value)}
                    className="p-0.5 text-slate-400 hover:text-rose-600 rounded shrink-0"
                    title={`Remove "${item.value}"`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 space-y-1.5">
            {showSearch && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={searchPlaceholder || `Search ${label.toLowerCase()}...`}
                  className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                  autoFocus
                />
              </div>
            )}
            <div className="flex items-center justify-between text-[11px] px-1">
              <span className="font-semibold text-slate-500">{selected.length} selected</span>
              <div className="flex items-center gap-2.5">
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="text-rose-600 hover:underline font-semibold"
                  >
                    Clear All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No matching options found.
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selected.includes(opt);
                return (
                  <label
                    key={opt}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer text-xs transition ${
                      checked
                        ? 'bg-teal-50 text-teal-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOption(opt)}
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span>{opt}</span>
                    </span>
                    {checked && <Check className="w-3.5 h-3.5 text-teal-600 shrink-0" />}
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function getDefaultCurrentYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const fyStart = now.getMonth() >= 3 ? y : y - 1;
  const candidate = `${fyStart}-${String(fyStart + 1).slice(-2)}`;
  return YEAR_OPTIONS.includes(candidate) ? candidate : YEAR_OPTIONS[0];
}

function isCropRotationActivity(act: Form1CRAActivity): boolean {
  const fd = act.formData as Partial<CropRotationFormData> | undefined;
  return (
    fd?.relatedFormKey === CROP_ROTATION_FORM_KEY ||
    act.activityName === CROP_ROTATION_FORM_LABEL
  );
}

function formatCropListDisplay(crops: string[], otherVal?: string): string {
  if (!Array.isArray(crops) || crops.length === 0) return '—';
  return crops
    .map((c) => (c === 'Other' && otherVal?.trim() ? `Other (${otherVal.trim()})` : c))
    .join(', ');
}

export default function CropRotationPracticesForm({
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
}: CropRotationPracticesFormProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject, getOptions } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [uniqueId, setUniqueId] = useState('');
  const [farmerName, setFarmerName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');

  const [selectedLandRecordId, setSelectedLandRecordId] = useState('');
  const [khasraNumber, setKhasraNumber] = useState('');
  const [landType, setLandType] = useState('');
  const [ownershipType, setOwnershipType] = useState('');
  const [landTypeOwnership, setLandTypeOwnership] = useState('');
  const [soilTypes, setSoilTypes] = useState<string[]>([]);
  const [soilTypeManual, setSoilTypeManual] = useState('');

  // Crop Rotation Form Fields
  const [year, setYear] = useState<string>(() => getDefaultCurrentYear());
  const [season, setSeason] = useState<CropRotationSeason>('Kharif');
  const [sowingDate, setSowingDate] = useState('');
  const [previousCrops, setPreviousCrops] = useState<string[]>([]);
  const [previousCropOther, setPreviousCropOther] = useState('');
  const [currentRotationCrops, setCurrentRotationCrops] = useState<string[]>([]);
  const [currentRotationCropOther, setCurrentRotationCropOther] = useState('');
  const [nextPlannedCrop, setNextPlannedCrop] = useState('');
  const [areaUnderCropRotationHa, setAreaUnderCropRotationHa] = useState('');
  const [irrigationSource, setIrrigationSource] = useState<string>('Rainfed');
  const [irrigationAvailability, setIrrigationAvailability] = useState<string>('None');
  const [seedVariety, setSeedVariety] = useState('');
  const [bioInputPractices, setBioInputPractices] = useState<string[]>([]);
  const [primaryObjective, setPrimaryObjective] = useState<string>('');
  const [remarks, setRemarks] = useState('');

  // Field Photo & Geo-tag
  const [fieldPhoto, setFieldPhoto] = useState<TempFormAttachmentPayload | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [geoTag, setGeoTag] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Register filters & modals
  const [searchQuery, setSearchQuery] = useState('');
  const [seasonFilter, setSeasonFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [viewingRecord, setViewingRecord] = useState<Form1CRAActivity | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<TempFormAttachmentPayload | null>(null);

  // Sync default workspace Organization & Project selection when not editing
  useEffect(() => {
    if (!editingId) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingId, resolveGeoSelection]);

  // Enforce mandatory rule: If Irrigation Source = Rainfed, Irrigation Availability automatically becomes None
  useEffect(() => {
    if (irrigationSource === 'Rainfed' && irrigationAvailability !== 'None') {
      setIrrigationAvailability('None');
    }
  }, [irrigationSource, irrigationAvailability]);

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

  const applyLandRecordFields = (lr: LandRecord | null) => {
    if (!lr) {
      setSelectedLandRecordId('');
      setKhasraNumber('');
      setLandType('');
      setOwnershipType('');
      setLandTypeOwnership('');
      setSoilTypes([]);
      setSoilTypeManual('');
      return;
    }
    setSelectedLandRecordId(lr.id);
    setKhasraNumber(lr.khasraNumber || '');
    const lt = lr.landType || '';
    const ot = lr.ownershipType || '';
    setLandType(lt);
    setOwnershipType(ot);
    setLandTypeOwnership([lt, ot].filter(Boolean).join(' / '));
    const soils = Array.isArray(lr.soilTypes) ? lr.soilTypes.filter(Boolean) : [];
    setSoilTypes(soils);
    setSoilTypeManual(soils.join(', '));
  };

  const handleSelectBeneficiary = (b: Beneficiary) => {
    const farmerLands = findLandRecordsForFarmer(b);
    const primaryLand = farmerLands[0] || null;

    setSelectedBeneficiaryId(b.id);
    setUniqueId(b.uniqueId || '');
    setFarmerName(b.name || '');
    setFatherHusbandName(b.fatherHusbandName || primaryLand?.fatherHusbandName || '');
    setGender(b.gender || 'Male');

    applyLandRecordFields(primaryLand);
  };

  const clearLinkedBeneficiary = () => {
    setSelectedBeneficiaryId('');
    setUniqueId('');
    setFarmerName('');
    setFatherHusbandName('');
    setGender('Male');
    applyLandRecordFields(null);
  };

  const resetForm = (keepGeo = false) => {
    setEditingId(null);
    clearLinkedBeneficiary();
    setYear(getDefaultCurrentYear());
    setSeason('Kharif');
    setSowingDate('');
    setPreviousCrops([]);
    setPreviousCropOther('');
    setCurrentRotationCrops([]);
    setCurrentRotationCropOther('');
    setNextPlannedCrop('');
    setAreaUnderCropRotationHa('');
    setIrrigationSource('Rainfed');
    setIrrigationAvailability('None');
    setSeedVariety('');
    setBioInputPractices([]);
    setPrimaryObjective('');
    setRemarks('');
    setFieldPhoto(null);
    setPhotoError(null);
    setGeoTag('');
    setGpsError(null);
    setFormError(null);
    if (!keepGeo) {
      setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    }
    onClearExternalEdit?.();
  };

  const handleStartEdit = (rec: Form1CRAActivity) => {
    const fd = (rec.formData || {}) as Partial<CropRotationFormData>;
    const matchedBen = beneficiaryByUniqueId.get((rec.uniqueId || '').trim().toLowerCase()) || null;

    setEditingId(rec.id);
    setFormError(null);
    setSelectedBeneficiaryId(matchedBen?.id || '');
    setUniqueId(rec.uniqueId || '');
    setFarmerName(rec.nameOfFarmer || matchedBen?.name || '');
    setFatherHusbandName(rec.fatherHusbandName || matchedBen?.fatherHusbandName || '');
    setGender(rec.gender || matchedBen?.gender || 'Male');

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
        clusterName: rec.clusterName || rec.cluster || matchedBen?.clusterName || matchedBen?.cluster || '',
        gramPanchayat: rec.gramPanchayat || matchedBen?.gramPanchayat || '',
        villageName: rec.villageName || rec.village || matchedBen?.villageName || matchedBen?.village || '',
      })
    );

    setSelectedLandRecordId(fd.landRecordId || '');
    setKhasraNumber(fd.khasraNumber || '');
    setLandType(fd.landType || '');
    setOwnershipType(fd.ownershipType || '');
    setLandTypeOwnership(
      fd.landTypeOwnership || [fd.landType, fd.ownershipType].filter(Boolean).join(' / ')
    );
    const soils = Array.isArray(fd.soilTypes) ? fd.soilTypes : [];
    setSoilTypes(soils);
    setSoilTypeManual(soils.join(', '));

    setYear(rec.year || getDefaultCurrentYear());
    const resolvedSeason: CropRotationSeason =
      rec.season === 'Rabi' ? 'Rabi' : rec.season === 'Zayad' || rec.season === 'Zaid' ? 'Zayad' : 'Kharif';
    setSeason(resolvedSeason);
    setSowingDate(fd.sowingDate || '');
    setPreviousCrops(Array.isArray(fd.previousCrops) ? fd.previousCrops : []);
    setPreviousCropOther(fd.previousCropOther || '');
    setCurrentRotationCrops(Array.isArray(fd.currentRotationCrops) ? fd.currentRotationCrops : []);
    setCurrentRotationCropOther(fd.currentRotationCropOther || '');
    setNextPlannedCrop(fd.nextPlannedCrop || '');
    setAreaUnderCropRotationHa(
      fd.areaUnderCropRotationHa !== undefined
        ? String(fd.areaUnderCropRotationHa)
        : rec.unit1Value
          ? String(rec.unit1Value)
          : ''
    );
    const src = fd.irrigationSource || 'Rainfed';
    setIrrigationSource(src);
    setIrrigationAvailability(src === 'Rainfed' ? 'None' : fd.irrigationAvailability || 'Adequate');
    setSeedVariety(fd.seedVariety || '');
    setBioInputPractices(Array.isArray(fd.bioInputPractices) ? fd.bioInputPractices : []);
    setPrimaryObjective(fd.primaryObjective || '');
    setRemarks(fd.remarks || rec.remark || '');
    setFieldPhoto(parseTempFormAttachment(fd.fieldPhoto));
    setPhotoError(null);
    setGeoTag(fd.geoTag || '');
    setGpsError(null);

    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord && isCropRotationActivity(externalEditRecord)) {
      handleStartEdit(externalEditRecord);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleSeasonChange = (nextSeason: CropRotationSeason) => {
    setSeason(nextSeason);
    const nextPrevFieldKey = buildScopedDropdownFieldKey(
      'cra_crop_rotation.previous_crop',
      nextSeason
    );
    const allowedPrev = new Set(getOptions(nextPrevFieldKey, SEASON_CROPS_MAP[nextSeason]));
    const allowedCurr = new Set(SEASON_CROPS_MAP[nextSeason]);
    setPreviousCrops((prev) => prev.filter((c) => allowedPrev.has(c)));
    setCurrentRotationCrops((prev) => prev.filter((c) => allowedCurr.has(c)));
  };

  const handleIrrigationSourceChange = (nextSource: string) => {
    setIrrigationSource(nextSource);
    if (nextSource === 'Rainfed') {
      setIrrigationAvailability('None');
    } else if (irrigationSource === 'Rainfed' && irrigationAvailability === 'None') {
      setIrrigationAvailability('Adequate');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoUploading(true);
    try {
      const payload = await readAndOptimizePhotoFile(file);
      setFieldPhoto(payload);
    } catch (err: any) {
      setPhotoError(err?.message || 'Unable to process field photo.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleCaptureGps = () => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(
        'GPS geolocation is not supported in this browser. Please enter Latitude, Longitude manually.'
      );
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setGeoTag(`${lat}, ${lng}`);
        setGpsLoading(false);
      },
      (err) => {
        setGpsError(
          err.message || 'Unable to fetch GPS location. Please allow location access or enter manually.'
        );
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!(geo.villageName || '').trim()) {
      setFormError('Please select Organization, Project & Geographic Hierarchy (including Village).');
      return;
    }
    if (!uniqueId.trim() && !farmerName.trim()) {
      setFormError('Please select a Beneficiary / Farmer from the register to auto-fetch details.');
      return;
    }
    if (!year) {
      setFormError('Please select Year.');
      return;
    }
    if (previousCrops.length === 0) {
      setFormError(`Please select at least one Previous Crop for ${season} season.`);
      return;
    }
    if (currentRotationCrops.length === 0) {
      setFormError(`Please select at least one Current / Adopted Rotation Crop for ${season} season.`);
      return;
    }
    const parsedArea = Number(areaUnderCropRotationHa);
    if (!areaUnderCropRotationHa.trim() || !Number.isFinite(parsedArea) || parsedArea < 0) {
      setFormError('Please enter a valid Area Under Crop Rotation (ha).');
      return;
    }
    if (!irrigationSource.trim()) {
      setFormError('Please select Irrigation Source.');
      return;
    }
    if (!primaryObjective) {
      setFormError('Please select Primary Objective of Rotation.');
      return;
    }

    const finalSoils =
      soilTypes.length > 0
        ? soilTypes
        : soilTypeManual
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

    const effectiveAvailability =
      irrigationSource === 'Rainfed' ? 'None' : irrigationAvailability;

    const existing = editingId ? activities.find((a) => a.id === editingId) : null;

    const formData: CropRotationFormData = {
      relatedFormKey: CROP_ROTATION_FORM_KEY,
      landRecordId: selectedLandRecordId || undefined,
      khasraNumber: khasraNumber.trim(),
      landType: landType.trim(),
      ownershipType: ownershipType.trim(),
      landTypeOwnership: landTypeOwnership.trim(),
      soilTypes: finalSoils,
      sowingDate,
      previousCrops: [...previousCrops],
      previousCropOther: previousCrops.includes('Other') ? previousCropOther.trim() : '',
      currentRotationCrops: [...currentRotationCrops],
      currentRotationCropOther: currentRotationCrops.includes('Other')
        ? currentRotationCropOther.trim()
        : '',
      nextPlannedCrop: nextPlannedCrop.trim(),
      areaUnderCropRotationHa: parsedArea,
      irrigationSource,
      irrigationAvailability: effectiveAvailability,
      seedVariety: seedVariety.trim(),
      bioInputPractices: [...bioInputPractices],
      primaryObjective,
      remarks: remarks.trim(),
      fieldPhoto: fieldPhoto ? serializeTempFormAttachment(fieldPhoto) : '',
      geoTag: geoTag.trim(),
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
      activityName: CROP_ROTATION_FORM_LABEL,
      unit1Name: 'Area Under Crop Rotation (ha)',
      unit1Value: parsedArea,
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
      setFormError(err?.message || 'Unable to save Crop Rotation Practices record right now.');
    } finally {
      setSubmitting(false);
    }
  };

  // Records scoped to Crop Rotation Practices
  const rotationRecords = useMemo(
    () => activities.filter(isCropRotationActivity),
    [activities]
  );

  const distinctYears = useMemo(
    () =>
      Array.from(
        new Set<string>(rotationRecords.map((r) => String(r.year || '').trim()).filter(Boolean))
      ).sort((a, b) => b.localeCompare(a)),
    [rotationRecords]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rotationRecords.filter((r) => {
      if (seasonFilter !== 'ALL' && r.season !== seasonFilter) return false;
      if (yearFilter !== 'ALL' && r.year !== yearFilter) return false;
      if (!q) return true;
      const fd = (r.formData || {}) as Partial<CropRotationFormData>;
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
        fd.khasraNumber,
        fd.landTypeOwnership,
        ...(fd.soilTypes || []),
        ...(fd.previousCrops || []),
        ...(fd.currentRotationCrops || []),
        fd.nextPlannedCrop,
        fd.irrigationSource,
        fd.seedVariety,
        fd.primaryObjective,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rotationRecords, searchQuery, seasonFilter, yearFilter]);

  const kpis = useMemo(() => {
    let totalArea = 0;
    const uniqueFarmers = new Set<string>();
    let rainfedCount = 0;
    filteredRecords.forEach((r) => {
      const fd = (r.formData || {}) as Partial<CropRotationFormData>;
      totalArea += Number(fd.areaUnderCropRotationHa ?? r.unit1Value ?? 0) || 0;
      if (r.uniqueId || r.nameOfFarmer) {
        uniqueFarmers.add((r.uniqueId || r.nameOfFarmer).trim().toLowerCase());
      }
      if (fd.irrigationSource === 'Rainfed') rainfedCount += 1;
    });
    return {
      total: filteredRecords.length,
      totalArea,
      uniqueFarmers: uniqueFarmers.size,
      rainfedCount,
    };
  }, [filteredRecords]);

  const handleExport = () => {
    const rows = filteredRecords.map((r, idx) => {
      const fd = (r.formData || {}) as Partial<CropRotationFormData>;
      return {
        'Sr. No.': idx + 1,
        Theme: r.theme || CRA_THEME_LABEL,
        'Related Form': CROP_ROTATION_FORM_LABEL,
        Project: r.projectName || '',
        State: r.stateName || '',
        District: r.districtName || '',
        Block: r.blockName || '',
        'Gram Panchayat': r.gramPanchayat || '',
        Village: r.villageName || r.village || '',
        'Beneficiary / Farmer Unique ID': r.uniqueId || '',
        'Farmer Name': r.nameOfFarmer || '',
        'Father / Husband Name': r.fatherHusbandName || '',
        'Khasra / Survey Number': fd.khasraNumber || '',
        'Land Type / Ownership Type': fd.landTypeOwnership || '',
        'Soil Type': Array.isArray(fd.soilTypes) ? fd.soilTypes.join(', ') : '',
        Year: r.year || '',
        Season: r.season || '',
        'Sowing Date': fd.sowingDate || '',
        'Previous Crop': formatCropListDisplay(fd.previousCrops || [], fd.previousCropOther),
        'Current / Adopted Rotation Crop': formatCropListDisplay(
          fd.currentRotationCrops || [],
          fd.currentRotationCropOther
        ),
        'Next Planned Crop': fd.nextPlannedCrop || '',
        'Area Under Crop Rotation (ha)': fd.areaUnderCropRotationHa ?? r.unit1Value ?? 0,
        'Irrigation Source': fd.irrigationSource || '',
        'Irrigation Availability': fd.irrigationAvailability || '',
        'Seed Variety': fd.seedVariety || '',
        'Bio-Input Practices': Array.isArray(fd.bioInputPractices)
          ? fd.bioInputPractices.join(', ')
          : '',
        'Primary Objective of Rotation': fd.primaryObjective || '',
        'Remarks / Field Notes': fd.remarks || r.remark || '',
        'Geo-tag': fd.geoTag || '',
        'Field Photo': parseTempFormAttachment(fd.fieldPhoto)?.name || '',
      };
    });
    onExportCSV(rows, 'CRA_Crop_Rotation_Practices');
  };

  const seasonCropOptions = SEASON_CROPS_MAP[season];
  const isRainfed = irrigationSource === 'Rainfed';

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
                <Sprout className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId
                    ? 'Edit Crop Rotation Practices Entry'
                    : 'Crop Rotation Practices — Climate-Resilient Agriculture (CRA)'}
                </h3>
                <p className="text-[11px] text-slate-600">
                  Select Organization, Project &amp; Geographic Hierarchy, and link a Beneficiary / Farmer to auto-fetch Farmer Profile &amp; Land Record details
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

            {/* 1. Registered Organization, Project & Geographic Hierarchy */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                1. Registered Organization, Project &amp; Geographic Hierarchy
              </h4>
              <ProjectGeoLinkSelector
                value={geo}
                onChange={setGeo}
                showVillage
                showGramPanchayat
              />
            </div>

            {/* 2. Beneficiary / Farmer Lookup & Auto-Fetched Farmer/Land Profile */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                    2. Auto-Fetch Beneficiary &amp; Land Record Details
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
                label="Search & Link Beneficiary / Farmer (Auto-fetches Farmer Profile & Land Records)"
                required={false}
              />

              {/* Multiple Khasra Plot Selector when farmer has >1 land records */}
              {matchedLandRecords.length > 1 && (
                <div className="p-3 rounded-lg bg-white border border-emerald-300 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-emerald-900">
                    Multiple Land Plots found for {farmerName} ({matchedLandRecords.length} Khasra records) — select plot:
                  </div>
                  <select
                    value={selectedLandRecordId}
                    onChange={(e) => {
                      const lr = matchedLandRecords.find((item) => item.id === e.target.value) || null;
                      applyLandRecordFields(lr);
                    }}
                    className="px-3 py-1.5 border border-emerald-300 rounded-lg text-xs bg-white text-slate-800 font-medium"
                  >
                    {matchedLandRecords.map((lr) => (
                      <option key={lr.id} value={lr.id}>
                        Khasra: {lr.khasraNumber || 'N/A'} — {lr.landType || 'Land'} /{' '}
                        {lr.ownershipType || 'Ownership'} (
                        {(lr.soilTypes || []).join(', ') || 'Soil N/A'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {linkedBeneficiary && matchedLandRecords.length === 0 && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>
                    No linked Land Record found in <strong>Land Records Detail</strong> for #{uniqueId}. You can enter Khasra, Land Type / Ownership Type, and Soil Type below or add them in Land Records Detail.
                  </span>
                </div>
              )}

              {/* Auto-Fetch Farmer & Land Record Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* 1. Beneficiary / Farmer Unique ID */}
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

                {/* 2. Father / Husband Name */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Father / Husband Name
                    </label>
                    {linkedBeneficiary && fatherHusbandName && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={fatherHusbandName}
                    readOnly={Boolean(linkedBeneficiary && fatherHusbandName)}
                    onChange={(e) => setFatherHusbandName(e.target.value)}
                    placeholder="Auto-fetched Father / Husband Name"
                    className={linkedBeneficiary && fatherHusbandName ? autoInputCls : inputCls}
                  />
                </div>

                {/* 3. Khasra / Survey Number */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Khasra / Survey Number
                    </label>
                    {selectedLandRecordId && khasraNumber && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={khasraNumber}
                    readOnly={Boolean(selectedLandRecordId && khasraNumber)}
                    onChange={(e) => setKhasraNumber(e.target.value)}
                    placeholder="Auto-fetched from Land Records"
                    className={`${selectedLandRecordId && khasraNumber ? autoInputCls : inputCls} font-mono`}
                  />
                </div>

                {/* 4. Land Type / Ownership Type */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Land Type / Ownership Type
                    </label>
                    {selectedLandRecordId && landTypeOwnership && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={landTypeOwnership}
                    readOnly={Boolean(selectedLandRecordId && landTypeOwnership)}
                    onChange={(e) => setLandTypeOwnership(e.target.value)}
                    placeholder="Auto-fetched from Land Records"
                    className={selectedLandRecordId && landTypeOwnership ? autoInputCls : inputCls}
                  />
                </div>

                {/* 5. Soil Type */}
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Soil Type</label>
                    {selectedLandRecordId && soilTypes.length > 0 && (
                      <span className="text-[10px] font-semibold text-emerald-700">Auto-fetched</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={soilTypeManual}
                    readOnly={Boolean(selectedLandRecordId && soilTypes.length > 0)}
                    onChange={(e) => {
                      setSoilTypeManual(e.target.value);
                      setSoilTypes(
                        e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                      );
                    }}
                    placeholder="Auto-fetched Soil Type(s) from Land Records"
                    className={
                      selectedLandRecordId && soilTypes.length > 0 ? autoInputCls : inputCls
                    }
                  />
                </div>
              </div>
            </div>

            {/* 3. Season, Sowing & Crop Rotation Sequence */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                3. Season, Sowing &amp; Crop Rotation Sequence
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
                  <label className={labelCls}>Sowing Date</label>
                  <input
                    type="date"
                    value={sowingDate}
                    onChange={(e) => setSowingDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Previous Crop (Season-Filtered Multi-Select with Add Option) */}
                <div className="space-y-2">
                  <MultiSelectDropdown
                    fieldKey={buildScopedDropdownFieldKey('cra_crop_rotation.previous_crop', season)}
                    label="Previous Crop (Multi-Select)"
                    badgeText={season}
                    options={seasonCropOptions}
                    selected={previousCrops}
                    onChange={setPreviousCrops}
                    required
                    placeholder={`-- Select Previous ${season} Crop(s) --`}
                    searchPlaceholder={`Search ${season} crops...`}
                  />
                  {previousCrops.includes('Other') && (
                    <input
                      type="text"
                      value={previousCropOther}
                      onChange={(e) => setPreviousCropOther(e.target.value)}
                      placeholder="Specify Other Previous Crop..."
                      className={inputCls}
                    />
                  )}
                </div>

                {/* Current / Adopted Rotation Crop (Season-Filtered Multi-Select) */}
                <div className="space-y-2">
                  <MultiSelectDropdown
                    label="Current / Adopted Rotation Crop (Multi-Select)"
                    badgeText={`${season} (${seasonCropOptions.length} crops)`}
                    options={seasonCropOptions}
                    selected={currentRotationCrops}
                    onChange={setCurrentRotationCrops}
                    required
                    placeholder={`-- Select Current / Adopted ${season} Crop(s) --`}
                    searchPlaceholder={`Search ${season} crops...`}
                  />
                  {currentRotationCrops.includes('Other') && (
                    <input
                      type="text"
                      value={currentRotationCropOther}
                      onChange={(e) => setCurrentRotationCropOther(e.target.value)}
                      placeholder="Specify Other Adopted Rotation Crop..."
                      className={inputCls}
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Next Planned Crop</label>
                  <input
                    type="text"
                    list="cra-next-planned-crops"
                    value={nextPlannedCrop}
                    onChange={(e) => setNextPlannedCrop(e.target.value)}
                    placeholder="e.g., Chickpea (Gram), Wheat, Summer Moong..."
                    className={inputCls}
                  />
                  <datalist id="cra-next-planned-crops">
                    {ALL_ROTATION_CROPS.map((crop) => (
                      <option key={crop} value={crop} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className={labelCls}>
                    Area Under Crop Rotation (ha) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={areaUnderCropRotationHa}
                    onChange={(e) => setAreaUnderCropRotationHa(e.target.value)}
                    placeholder="e.g., 0.80"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelCls}>Seed Variety</label>
                  <input
                    type="text"
                    value={seedVariety}
                    onChange={(e) => setSeedVariety(e.target.value)}
                    placeholder="e.g., JS-9560, JG-14, Local Improved"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* 4. Irrigation, Bio-Input Practices & Rotation Objective */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                4. Irrigation, Bio-Input Practices &amp; Primary Objective
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <ManagedDropdown
                    fieldKey="cra_crop_rotation.irrigation_source"
                    label="Irrigation Source"
                    value={irrigationSource}
                    onChange={handleIrrigationSourceChange}
                    defaultOptions={[...IRRIGATION_SOURCE_OPTIONS]}
                    required
                    placeholder="-- Select Irrigation Source --"
                    accentRingClass="focus:ring-teal-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Irrigation Availability <span className="text-rose-500">*</span>
                    </label>
                    {isRainfed && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        Auto: None (Rainfed)
                      </span>
                    )}
                  </div>
                  <select
                    required
                    value={isRainfed ? 'None' : irrigationAvailability}
                    disabled={isRainfed}
                    onChange={(e) => setIrrigationAvailability(e.target.value)}
                    className={isRainfed ? autoInputCls : inputCls}
                  >
                    {IRRIGATION_AVAILABILITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <ManagedDropdown
                    fieldKey="cra_crop_rotation.primary_objective"
                    label="Primary Objective of Rotation"
                    value={primaryObjective}
                    onChange={setPrimaryObjective}
                    defaultOptions={[...PRIMARY_OBJECTIVE_OPTIONS]}
                    required
                    placeholder="-- Select Primary Objective --"
                    accentRingClass="focus:ring-teal-500"
                  />
                </div>
              </div>

              {/* Bio-Input Practices (Multi-Select Dropdown with Add Option) */}
              <MultiSelectDropdown
                fieldKey="cra_crop_rotation.bio_input_practices"
                label="Bio-Input Practices (Multi-Select)"
                options={[...BIO_INPUT_PRACTICE_OPTIONS]}
                selected={bioInputPractices}
                onChange={setBioInputPractices}
                badgeText={
                  bioInputPractices.length > 0 ? `${bioInputPractices.length} selected` : undefined
                }
                placeholder="-- Select Bio-Input Practice(s) --"
                searchPlaceholder="Search bio-input practices..."
                exclusiveOption="None"
              />
            </div>

            {/* 5. Remarks, Field Photo & Geo-Tag */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                5. Remarks / Field Notes, Field Photo &amp; Geo-Tag
              </h4>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-1">
                  <label className={labelCls}>Remarks / Field Notes</label>
                  <textarea
                    rows={3}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Field observations, soil condition, pest/weed notes, farmer feedback..."
                    className={inputCls}
                  />
                </div>

                {/* Field Photo Upload */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
                  <label className="block text-xs font-semibold text-slate-800">
                    Field Photo (JPG / PNG / WEBP)
                  </label>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={photoUploading}
                    onClick={() => photoInputRef.current?.click()}
                    className="w-full px-3 py-2 bg-white hover:bg-teal-50 border border-slate-300 hover:border-teal-300 text-slate-800 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5 text-teal-600" />
                    <span>
                      {photoUploading
                        ? 'Processing Photo...'
                        : fieldPhoto
                          ? 'Replace Field Photo'
                          : 'Upload Field Photo'}
                    </span>
                  </button>

                  {fieldPhoto && (
                    <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2">
                      <img
                        src={fieldPhoto.dataUrl}
                        alt={fieldPhoto.name}
                        className="w-10 h-10 rounded object-cover border border-emerald-200 shrink-0 cursor-pointer"
                        onClick={() => setPreviewPhoto(fieldPhoto)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-emerald-900 truncate">
                          {fieldPhoto.name}
                        </div>
                        <div className="text-[10px] text-emerald-700 font-mono">
                          {formatFileSize(fieldPhoto.size)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto(fieldPhoto)}
                        className="text-blue-700 hover:underline text-[11px] font-semibold shrink-0"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => setFieldPhoto(null)}
                        className="text-rose-600 hover:text-rose-800 p-0.5"
                        title="Remove Field Photo"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {photoError && (
                    <p className="text-[11px] text-rose-600 font-medium">{photoError}</p>
                  )}
                </div>

                {/* Geo-Tag GPS Coordinates */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
                  <label className="block text-xs font-semibold text-slate-800">
                    Geo-Tag (Latitude, Longitude)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={geoTag}
                      onChange={(e) => setGeoTag(e.target.value)}
                      placeholder="e.g., 22.598612, 80.371421"
                      className={`${inputCls} font-mono`}
                    />
                    <button
                      type="button"
                      disabled={gpsLoading}
                      onClick={handleCaptureGps}
                      className="px-2.5 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                      title="Capture current GPS coordinates"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>{gpsLoading ? '...' : 'GPS'}</span>
                    </button>
                  </div>
                  {gpsError && (
                    <p className="text-[11px] text-rose-600 font-medium">{gpsError}</p>
                  )}
                  {geoTag && !gpsError && (
                    <p className="text-[10px] text-teal-700 font-medium flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span>Coordinates recorded: {geoTag}</span>
                    </p>
                  )}
                </div>
              </div>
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
                disabled={submitting || photoUploading}
                className="px-5 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Crop Rotation Entry'
                    : 'Save Crop Rotation Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CROP ROTATION PRACTICES REGISTER */}
      {!hideSummaryTable && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Rotation Entries</span>
                <Sprout className="w-4 h-4 text-teal-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {kpis.total}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Rotation Area</span>
                <Leaf className="w-4 h-4 text-emerald-600" />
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
                <span>Rainfed Plots</span>
                <Droplets className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums">
                {kpis.rainfedCount}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sprout className="w-4 h-4 text-teal-600" />
                  <span>Crop Rotation Practices Register</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {filteredRecords.length}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Theme: Climate-Resilient Agriculture (CRA)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search farmer, ID, Khasra, crop..."
                    className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white w-56 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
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
                    <th className="py-2.5 px-3 font-bold">Land &amp; Soil</th>
                    <th className="py-2.5 px-3 font-bold">Year / Season</th>
                    <th className="py-2.5 px-3 font-bold">Crop Rotation Sequence</th>
                    <th className="py-2.5 px-3 font-bold">Area &amp; Irrigation</th>
                    <th className="py-2.5 px-3 font-bold">Bio-Inputs &amp; Objective</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No Crop Rotation Practices records yet. Submit an entry above to start tracking.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((r) => {
                      const fd = (r.formData || {}) as Partial<CropRotationFormData>;
                      const photo = parseTempFormAttachment(fd.fieldPhoto);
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
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {[r.villageName || r.village, r.gramPanchayat, r.blockName, r.districtName]
                                .filter(Boolean)
                                .join(', ')}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[160px]">
                            <div className="font-mono font-semibold text-slate-800">
                              Khasra: {fd.khasraNumber || '—'}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {fd.landTypeOwnership || '—'}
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

                          <td className="py-2.5 px-3 align-top min-w-[220px] space-y-0.5">
                            <div className="text-[11px]">
                              <span className="font-semibold text-slate-500">Prev: </span>
                              <span className="text-slate-800">
                                {formatCropListDisplay(fd.previousCrops || [], fd.previousCropOther)}
                              </span>
                            </div>
                            <div className="text-[11px]">
                              <span className="font-semibold text-teal-700">Adopted: </span>
                              <span className="font-semibold text-slate-900">
                                {formatCropListDisplay(
                                  fd.currentRotationCrops || [],
                                  fd.currentRotationCropOther
                                )}
                              </span>
                            </div>
                            {fd.nextPlannedCrop && (
                              <div className="text-[11px]">
                                <span className="font-semibold text-indigo-700">Next: </span>
                                <span className="text-slate-700">{fd.nextPlannedCrop}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-mono font-bold text-emerald-700">
                              {(Number(fd.areaUnderCropRotationHa ?? r.unit1Value ?? 0) || 0).toFixed(2)}{' '}
                              ha
                            </div>
                            <div className="text-[11px] text-slate-700">
                              {fd.irrigationSource || '—'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Avail: {fd.irrigationAvailability || '—'}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[180px]">
                            <div className="text-[11px] font-semibold text-slate-800">
                              {fd.primaryObjective || '—'}
                            </div>
                            {Array.isArray(fd.bioInputPractices) &&
                              fd.bioInputPractices.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {fd.bioInputPractices.map((bp) => (
                                    <span
                                      key={bp}
                                      className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                                    >
                                      {bp}
                                    </span>
                                  ))}
                                </div>
                              )}
                            {photo && (
                              <button
                                type="button"
                                onClick={() => setPreviewPhoto(photo)}
                                className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:underline"
                              >
                                <ImageIcon className="w-3 h-3" />
                                View Field Photo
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
          const fd = (viewingRecord.formData || {}) as Partial<CropRotationFormData>;
          const photo = parseTempFormAttachment(fd.fieldPhoto);
          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-5 py-3.5 bg-teal-50 border-b border-teal-200 flex items-center justify-between shrink-0">
                  <h4 className="text-sm font-bold text-slate-900">
                    Crop Rotation Practices — {viewingRecord.nameOfFarmer} (#{viewingRecord.uniqueId})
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
                      ['Khasra / Survey No.', fd.khasraNumber || '—'],
                      ['Land Type / Ownership', fd.landTypeOwnership || '—'],
                      [
                        'Soil Type',
                        Array.isArray(fd.soilTypes) && fd.soilTypes.length > 0
                          ? fd.soilTypes.join(', ')
                          : '—',
                      ],
                      ['Year', viewingRecord.year || '—'],
                      ['Season', viewingRecord.season || '—'],
                      ['Sowing Date', fd.sowingDate || '—'],
                      [
                        'Area Under Rotation (ha)',
                        `${(Number(fd.areaUnderCropRotationHa ?? viewingRecord.unit1Value ?? 0) || 0).toFixed(2)} ha`,
                      ],
                      ['Irrigation Source', fd.irrigationSource || '—'],
                      ['Irrigation Availability', fd.irrigationAvailability || '—'],
                      ['Seed Variety', fd.seedVariety || '—'],
                      ['Primary Objective', fd.primaryObjective || '—'],
                      ['Geo-Tag', fd.geoTag || '—'],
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
                        Previous Crop(s)
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {formatCropListDisplay(fd.previousCrops || [], fd.previousCropOther)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-teal-50/50 border border-teal-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Current / Adopted Rotation Crop(s)
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {formatCropListDisplay(
                          fd.currentRotationCrops || [],
                          fd.currentRotationCropOther
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Next Planned Crop
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {fd.nextPlannedCrop || '—'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Bio-Input Practices
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {Array.isArray(fd.bioInputPractices) && fd.bioInputPractices.length > 0
                          ? fd.bioInputPractices.join(', ')
                          : '—'}
                      </div>
                    </div>
                  </div>

                  {(fd.remarks || viewingRecord.remark) && (
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Remarks / Field Notes
                      </div>
                      <div className="mt-0.5 text-slate-800">
                        {fd.remarks || viewingRecord.remark}
                      </div>
                    </div>
                  )}

                  {photo && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={photo.dataUrl}
                          alt={photo.name}
                          className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0 cursor-pointer"
                          onClick={() => setPreviewPhoto(photo)}
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase text-slate-500">
                            Field Photo
                          </div>
                          <div className="font-semibold text-slate-900 truncate">{photo.name}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto(photo)}
                          className="px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 rounded text-xs font-semibold"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadTempFormAttachment(photo)}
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

      {/* PHOTO PREVIEW MODAL */}
      {previewPhoto && (
        <div className="fixed inset-0 z-[55] bg-slate-900/70 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 truncate">
                Field Photo — {previewPhoto.name}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadTempFormAttachment(previewPhoto)}
                  className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  className="p-1 text-slate-600 hover:bg-slate-200 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-slate-50 min-h-[360px]">
              <img
                src={previewPhoto.dataUrl}
                alt={previewPhoto.name}
                className="max-w-full max-h-[70vh] object-contain rounded border border-slate-200 shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
