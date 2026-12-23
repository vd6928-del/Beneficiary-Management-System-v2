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
  Form2TrainingMeeting,
  TrainingParticipant,
  VillageType,
} from '../types';
import { generateId } from '../utils';
import {
  generateUniqueMeetingId,
  getDisplayMeetingId,
  getMeetingParticipants,
  getMeetingParticipantSummary,
  isValidMeetingId,
} from '../lib/trainingMeetingUtils';
import { sameGeo } from '../lib/geoHierarchy';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { EMPTY_COST_ALLOCATION } from './CostAllocationFields';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  DatePeriodPicker,
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  YEAR_OPTIONS,
  deriveYearMonthFromDate,
  formatYearFY,
  normalizeYearDropdownOptions,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Eye,
  FileText,
  Filter,
  Hash,
  LayoutList,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Table2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface TrainingsMeetingsProps {
  trainings: Form2TrainingMeeting[];
  beneficiaries: Beneficiary[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
  onAdd: (t: Form2TrainingMeeting) => void;
  onUpdate: (t: Form2TrainingMeeting) => void;
  onDelete: (id: string) => void;
  onExportCSV: (customRows?: Record<string, any>[]) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form2TrainingMeeting | null;
  onClearExternalEdit?: () => void;
}

const MEETINGS_PER_PAGE = 15;

const DEFAULT_TRAINING_THEMES = [
  'Capacity Building',
  'Organic & Natural Farming',
  'Climate Resilient Agriculture',
  'Water Budgeting & Conservation',
  'Nutrition & Health Awareness',
  'Governance & Institution Building',
  'General Meetings & Trainings',
];

const DEFAULT_TRAINING_ACTIVITIES = [
  'VDC – Village Development Committee Meeting',
  'FFS - Farmer Field School',
  'Village Level Training',
  'Vermicomposting Training',
  'NPM / Bio-input Preparation Workshop',
  'Exposure Visit Orientation',
  'Water Budgeting Meeting',
  'Farmer Group Review Meeting',
];

const THEME_TRAINING_ACTIVITIES: Record<string, string[]> = {
  'Capacity Building': [
    'VDC – Village Development Committee Meeting',
    'Village Level Training',
  ],
  'Organic & Natural Farming': [
    'Vermicomposting Training',
    'NPM / Bio-input Preparation Workshop',
  ],
  'Climate Resilient Agriculture': [
    'FFS - Farmer Field School',
    'Farmer Group Review Meeting',
  ],
  'Water Budgeting & Conservation': [
    'Water Budgeting Meeting',
  ],
  'Nutrition & Health Awareness': [],
  'Governance & Institution Building': [],
  'General Meetings & Trainings': [
    'Exposure Visit Orientation',
  ],
};

const ACTIVITY_TO_THEME: Record<string, string> = {
  'VDC – Village Development Committee Meeting': 'Capacity Building',
  'Village Level Training': 'Capacity Building',
  'Vermicomposting Training': 'Organic & Natural Farming',
  'NPM / Bio-input Preparation Workshop': 'Organic & Natural Farming',
  'FFS - Farmer Field School': 'Climate Resilient Agriculture',
  'Farmer Group Review Meeting': 'Climate Resilient Agriculture',
  'Water Budgeting Meeting': 'Water Budgeting & Conservation',
  'Exposure Visit Orientation': 'General Meetings & Trainings',
};

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'training_theme', label: 'Theme' },
  {
    fieldKey: 'training_activity',
    label: 'Activity / Meeting Name',
    parentFieldKey: 'training_theme',
    parentLabel: 'Theme',
    parentDefaultOptions: DEFAULT_TRAINING_THEMES,
  },
];

function generateDeleteMathCaptcha(): { expression: string; answer: number } {
  const ops = ['+', '-', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)];
  if (op === '+') {
    const a = Math.floor(Math.random() * 15) + 4;
    const b = Math.floor(Math.random() * 15) + 3;
    return { expression: `${a} + ${b}`, answer: a + b };
  }
  if (op === '-') {
    const a = Math.floor(Math.random() * 16) + 10;
    const b = Math.floor(Math.random() * (a - 3)) + 2;
    return { expression: `${a} - ${b}`, answer: a - b };
  }
  const a = Math.floor(Math.random() * 8) + 2;
  const b = Math.floor(Math.random() * 8) + 2;
  return { expression: `${a} × ${b}`, answer: a * b };
}

export default function TrainingsMeetings({
  trainings,
  beneficiaries,
  costCategories = [],
  costCentres = [],
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: TrainingsMeetingsProps) {
  const resolveGeoSelection = useGeoSelectionResolver();
  const { activeOrganization, dropdownOptions, getOptions } = usePortalConfig();

  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form2TrainingMeeting | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Form2TrainingMeeting | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{
    expression: string;
    answer: number;
  }>(() => generateDeleteMathCaptcha());
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState<string | null>(null);

  const isDeleteCaptchaSolved =
    deleteCaptchaInput.trim() !== '' &&
    /^-?\d+$/.test(deleteCaptchaInput.trim()) &&
    Number(deleteCaptchaInput.trim()) === deleteCaptcha.answer;

  const openDeleteModal = (record: Form2TrainingMeeting) => {
    setDeleteTarget(record);
    setDeleteCaptcha(generateDeleteMathCaptcha());
    setDeleteCaptchaInput('');
    setDeleteCaptchaError(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (!isDeleteCaptchaSolved) {
      setDeleteCaptchaError(
        'Incorrect Arithmetic CAPTCHA answer. Please solve the equation correctly to confirm deletion.'
      );
      return;
    }
    const targetId = deleteTarget.id;
    onDelete(targetId);
    if (editId === targetId) {
      resetForm();
    }
    setDeleteTarget(null);
    setDeleteCaptchaInput('');
    setDeleteCaptchaError(null);
  };

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);

  // Meeting-level Form Fields
  const [meetingId, setMeetingId] = useState<string>(() =>
    generateUniqueMeetingId(trainings.map((t) => getDisplayMeetingId(t)))
  );
  const [cluster, setCluster] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [village, setVillage] = useState<VillageType>('');
  const [theme, setTheme] = useState('');
  const [activityName, setActivityName] = useState('');
  const [dateOfTrainingMeeting, setDateOfTrainingMeeting] = useState('');
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [beneficiaryType, setBeneficiaryType] = useState<'Direct' | 'Indirect'>('Direct');
  const [agenda, setAgenda] = useState('');
  const [remarks, setRemarks] = useState('');

  // Multi-beneficiary selection state
  const [participants, setParticipants] = useState<TrainingParticipant[]>([]);
  const [selectedFamilyUniqueId, setSelectedFamilyUniqueId] = useState('');
  const [selectedBeneficiaryUniqueId, setSelectedBeneficiaryUniqueId] = useState('');
  const [beneficiarySearch, setBeneficiarySearch] = useState('');
  const [includeAllProjectVillages, setIncludeAllProjectVillages] = useState(false);
  const [showMultiPicker, setShowMultiPicker] = useState(false);
  const [multiCheckedIds, setMultiCheckedIds] = useState<string[]>([]);

  // Display / Filter / Pagination state for Show Table section
  const [viewMode, setViewMode] = useState<'form' | 'table'>('form');
  const [showFilterPanel, setShowFilterPanel] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterYear, setFilterYear] = useState('ALL');
  const [filterVillage, setFilterVillage] = useState('ALL');
  const [filterTheme, setFilterTheme] = useState('ALL');
  const [filterActivity, setFilterActivity] = useState('ALL');
  const [filterType, setFilterType] = useState<'ALL' | 'Direct' | 'Indirect'>('ALL');
  const [filterGender, setFilterGender] = useState<'ALL' | 'Male' | 'Female' | 'Other'>('ALL');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const existingMeetingIds = useMemo(
    () => trainings.map((t) => getDisplayMeetingId(t)),
    [trainings]
  );

  const { customActivitiesByTheme, customActivityToTheme } = useMemo(() => {
    const allThemes = getOptions('training_theme', DEFAULT_TRAINING_THEMES);
    const byTheme = new Map<string, string[]>();
    const toTheme = new Map<string, string>();
    const prefix = 'training_activity::';
    for (const opt of dropdownOptions) {
      if (!opt.fieldKey.startsWith(prefix)) continue;
      const rawThemeKey = opt.fieldKey.slice(prefix.length).trim().toLowerCase();
      if (!rawThemeKey) continue;
      const displayTheme =
        allThemes.find((t) => t.trim().toLowerCase() === rawThemeKey) ||
        opt.fieldKey.slice(prefix.length).trim();
      const existing = byTheme.get(rawThemeKey) || [];
      if (!existing.some((v) => v.toLowerCase() === opt.value.trim().toLowerCase())) {
        existing.push(opt.value);
        byTheme.set(rawThemeKey, existing);
      }
      const actLow = opt.value.trim().toLowerCase();
      if (actLow && !toTheme.has(actLow)) {
        toTheme.set(actLow, displayTheme);
      }
    }
    return { customActivitiesByTheme: byTheme, customActivityToTheme: toTheme };
  }, [dropdownOptions, getOptions]);

  const defaultActivityOptionsForTheme = useMemo(() => {
    const cleanTheme = theme.trim().toLowerCase();
    if (!cleanTheme) return DEFAULT_TRAINING_ACTIVITIES;
    const matchedEntry = Object.entries(THEME_TRAINING_ACTIVITIES).find(
      ([k]) => k.toLowerCase() === cleanTheme
    );
    return matchedEntry ? matchedEntry[1] : [];
  }, [theme]);

  useEffect(() => {
    if (!isEditing && !meetingId) {
      setMeetingId(generateUniqueMeetingId(existingMeetingIds));
    }
  }, [isEditing, meetingId, existingMeetingIds]);

  const beneficiaryLookup = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    for (const b of beneficiaries) {
      const key = String(b.uniqueId || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, b);
      }
    }
    return map;
  }, [beneficiaries]);

  // Scoped beneficiaries for the linked Unique ID dropdown and multi-picker
  const geoScopedBeneficiaries = useMemo(() => {
    return beneficiaries
      .filter((b) => {
        if (projectGeo.organizationId && b.organizationId && b.organizationId !== projectGeo.organizationId) {
          return false;
        }
        if (projectGeo.projectId && b.projectId && b.projectId !== projectGeo.projectId) {
          return false;
        }
        if (projectGeo.stateName && b.stateName && !sameGeo(b.stateName, projectGeo.stateName)) {
          return false;
        }
        if (projectGeo.districtName && b.districtName && !sameGeo(b.districtName, projectGeo.districtName)) {
          return false;
        }
        if (!includeAllProjectVillages) {
          const bCluster = b.clusterName || b.cluster;
          if (projectGeo.clusterName && bCluster && !sameGeo(bCluster, projectGeo.clusterName)) {
            return false;
          }
          if (projectGeo.villageName && !sameGeo(b.village || b.villageName, projectGeo.villageName)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.uniqueId.localeCompare(b.uniqueId));
  }, [beneficiaries, projectGeo, includeAllProjectVillages]);

  const getBeneficiaryFamilyId = (b?: Beneficiary | null): string =>
    b ? resolveBeneficiaryFamilyUniqueId(b) || b.familyUniqueId || '' : '';

  const familyDropdownOptions = useMemo(() => {
    const map = new Map<
      string,
      { familyId: string; count: number; headName: string; village: string }
    >();
    for (const b of geoScopedBeneficiaries) {
      const famId = getBeneficiaryFamilyId(b).trim();
      if (!famId) continue;
      const existing = map.get(famId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(famId, {
          familyId: famId,
          count: 1,
          headName: b.name || '',
          village: b.village || '',
        });
      }
    }
    const q = beneficiarySearch.trim().toLowerCase();
    const list = Array.from(map.values()).sort((a, b) =>
      a.familyId.localeCompare(b.familyId)
    );
    if (!q) return list;
    const matchingFamIds = new Set(
      geoScopedBeneficiaries
        .filter(
          (b) =>
            getBeneficiaryFamilyId(b).toLowerCase().includes(q) ||
            b.uniqueId.toLowerCase().includes(q) ||
            b.name.toLowerCase().includes(q) ||
            (b.fatherHusbandName && b.fatherHusbandName.toLowerCase().includes(q)) ||
            (b.category && b.category.toLowerCase().includes(q)) ||
            (b.hamletTola && b.hamletTola.toLowerCase().includes(q)) ||
            b.village.toLowerCase().includes(q) ||
            (b.aadhaarNo && b.aadhaarNo.toLowerCase().includes(q)) ||
            (b.mobileNo && b.mobileNo.includes(q))
        )
        .map((b) => getBeneficiaryFamilyId(b).trim())
        .filter(Boolean)
    );
    return list.filter((item) => matchingFamIds.has(item.familyId));
  }, [geoScopedBeneficiaries, beneficiarySearch]);

  const dropdownFilteredBeneficiaries = useMemo(() => {
    const q = beneficiarySearch.trim().toLowerCase();
    const famFilter = selectedFamilyUniqueId.trim().toLowerCase();
    return geoScopedBeneficiaries.filter((b) => {
      const famId = getBeneficiaryFamilyId(b);
      if (famFilter && famId.trim().toLowerCase() !== famFilter) return false;
      if (!q) return true;
      return (
        famId.toLowerCase().includes(q) ||
        b.uniqueId.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        (b.fatherHusbandName && b.fatherHusbandName.toLowerCase().includes(q)) ||
        (b.category && b.category.toLowerCase().includes(q)) ||
        (b.hamletTola && b.hamletTola.toLowerCase().includes(q)) ||
        b.village.toLowerCase().includes(q) ||
        (b.aadhaarNo && b.aadhaarNo.toLowerCase().includes(q)) ||
        (b.mobileNo && b.mobileNo.includes(q))
      );
    });
  }, [geoScopedBeneficiaries, beneficiarySearch, selectedFamilyUniqueId]);

  const selectedLinkedBeneficiary = useMemo(() => {
    if (!selectedBeneficiaryUniqueId) return null;
    return beneficiaryLookup.get(selectedBeneficiaryUniqueId.trim().toLowerCase()) || null;
  }, [selectedBeneficiaryUniqueId, beneficiaryLookup]);

  const alreadyAddedKeys = useMemo(
    () => new Set(participants.map((p) => p.uniqueId.trim().toLowerCase())),
    [participants]
  );

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
    setCluster(next.clusterName || '');
    setGramPanchayat(next.gramPanchayat || '');
    setVillage(next.villageName || '');
    setSelectedFamilyUniqueId('');
    setSelectedBeneficiaryUniqueId('');
  };

  const syncGeoFromBeneficiaryIfEmpty = (b: Beneficiary) => {
    if (projectGeo.villageName) return;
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
    setVillage(resolvedGeo.villageName || b.village);
    if (resolvedGeo.clusterName || b.cluster) {
      setCluster(resolvedGeo.clusterName || b.cluster);
    }
    if (resolvedGeo.gramPanchayat || b.gramPanchayat) {
      setGramPanchayat(resolvedGeo.gramPanchayat || b.gramPanchayat);
    }
  };

  const handleAddSingleLinkedBeneficiary = () => {
    if (!selectedLinkedBeneficiary) {
      setFormError('Please select a Beneficiary Unique ID from the linked dropdown.');
      return;
    }
    const key = selectedLinkedBeneficiary.uniqueId.trim().toLowerCase();
    if (alreadyAddedKeys.has(key)) {
      setFormError(
        `${selectedLinkedBeneficiary.name} (#${selectedLinkedBeneficiary.uniqueId}) is already in this meeting roster.`
      );
      return;
    }
    const nextRow: TrainingParticipant = {
      familyUniqueId: getBeneficiaryFamilyId(selectedLinkedBeneficiary),
      uniqueId: selectedLinkedBeneficiary.uniqueId,
      nameOfParticipant: selectedLinkedBeneficiary.name,
      fatherHusbandName: selectedLinkedBeneficiary.fatherHusbandName || '',
      gender: selectedLinkedBeneficiary.gender,
      category: selectedLinkedBeneficiary.category || '',
      hamletTola: selectedLinkedBeneficiary.hamletTola || '',
      aadhaarNo: selectedLinkedBeneficiary.aadhaarNo || '',
      mobileNo: selectedLinkedBeneficiary.mobileNo || '',
      village: selectedLinkedBeneficiary.village,
      beneficiaryType,
    };
    setParticipants((prev) => [...prev, nextRow]);
    syncGeoFromBeneficiaryIfEmpty(selectedLinkedBeneficiary);
    setSelectedBeneficiaryUniqueId('');
    setFormError(null);
  };

  const handleToggleMultiCheck = (uniqueId: string) => {
    setMultiCheckedIds((prev) =>
      prev.includes(uniqueId) ? prev.filter((id) => id !== uniqueId) : [...prev, uniqueId]
    );
  };

  const handleAddMultiCheckedBeneficiaries = () => {
    if (multiCheckedIds.length === 0) return;
    const toAdd: TrainingParticipant[] = [];
    let firstBen: Beneficiary | null = null;
    for (const uId of multiCheckedIds) {
      const key = uId.trim().toLowerCase();
      if (alreadyAddedKeys.has(key)) continue;
      const b = beneficiaryLookup.get(key);
      if (!b) continue;
      if (!firstBen) firstBen = b;
      toAdd.push({
        familyUniqueId: getBeneficiaryFamilyId(b),
        uniqueId: b.uniqueId,
        nameOfParticipant: b.name,
        fatherHusbandName: b.fatherHusbandName || '',
        gender: b.gender,
        category: b.category || '',
        hamletTola: b.hamletTola || '',
        aadhaarNo: b.aadhaarNo || '',
        mobileNo: b.mobileNo || '',
        village: b.village,
        beneficiaryType,
      });
    }
    if (toAdd.length > 0) {
      setParticipants((prev) => [...prev, ...toAdd]);
      if (firstBen) syncGeoFromBeneficiaryIfEmpty(firstBen);
    }
    setMultiCheckedIds([]);
    setShowMultiPicker(false);
    setFormError(null);
  };

  const handleChangeRowBeneficiaryByUniqueId = (rowIndex: number, newUniqueId: string) => {
    const cleanKey = newUniqueId.trim().toLowerCase();
    const matched = beneficiaryLookup.get(cleanKey);
    if (!matched) return;
    const duplicateIdx = participants.findIndex(
      (p, idx) => idx !== rowIndex && p.uniqueId.trim().toLowerCase() === cleanKey
    );
    if (duplicateIdx !== -1) {
      setFormError(
        `${matched.name} (#${matched.uniqueId}) is already selected in row ${duplicateIdx + 1}.`
      );
      return;
    }
    setParticipants((prev) =>
      prev.map((row, idx) =>
        idx === rowIndex
          ? {
              ...row,
              familyUniqueId: getBeneficiaryFamilyId(matched),
              uniqueId: matched.uniqueId,
              nameOfParticipant: matched.name,
              fatherHusbandName: matched.fatherHusbandName || '',
              gender: matched.gender,
              category: matched.category || '',
              hamletTola: matched.hamletTola || '',
              aadhaarNo: matched.aadhaarNo || row.aadhaarNo || '',
              mobileNo: matched.mobileNo || row.mobileNo || '',
              village: matched.village,
            }
          : row
      )
    );
    setFormError(null);
  };

  const handleUpdateParticipantRow = (
    rowIndex: number,
    patch: Partial<TrainingParticipant>
  ) => {
    setParticipants((prev) =>
      prev.map((row, idx) => (idx === rowIndex ? { ...row, ...patch } : row))
    );
  };

  const handleRemoveParticipantRow = (rowIndex: number) => {
    setParticipants((prev) => prev.filter((_, idx) => idx !== rowIndex));
  };

  const handleEdit = (t: Form2TrainingMeeting) => {
    setIsEditing(true);
    setEditId(t.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: t.organizationId || '',
      organizationName: t.organizationName || '',
      projectId: t.projectId || '',
      projectName: t.projectName || '',
      stateName: t.stateName || '',
      districtName: t.districtName || '',
      tehsilName: t.tehsilName || '',
      blockName: t.blockName || '',
      clusterName: t.clusterName || t.cluster || '',
      gramPanchayat: t.gramPanchayat || '',
      villageName: t.village || '',
    });
    setProjectGeo(resolvedGeo);
    setMeetingId(getDisplayMeetingId(t));
    setCluster(resolvedGeo.clusterName || t.cluster);
    setGramPanchayat(resolvedGeo.gramPanchayat || t.gramPanchayat);
    setVillage(resolvedGeo.villageName || t.village);
    setTheme(t.theme);
    setActivityName(t.activityName);
    setDateOfTrainingMeeting(t.dateOfTrainingMeeting);
    const derivedPeriod = deriveYearMonthFromDate(t.dateOfTrainingMeeting || '');
    setYear(derivedPeriod.fyYear || formatYearFY(t.year, t.dateOfTrainingMeeting));
    setMonth(derivedPeriod.month || t.month || '');
    setBeneficiaryType(t.beneficiaryType || 'Direct');
    setAgenda(t.agenda || '');
    setRemarks(t.remarks || '');
    setParticipants(
      getMeetingParticipants(t).map((p) => {
        const master = beneficiaryLookup.get(p.uniqueId.trim().toLowerCase());
        return {
          ...p,
          familyUniqueId: p.familyUniqueId || getBeneficiaryFamilyId(master),
          category: p.category || master?.category || '',
          hamletTola: p.hamletTola || master?.hamletTola || '',
          aadhaarNo: p.aadhaarNo || master?.aadhaarNo || '',
          mobileNo: p.mobileNo || master?.mobileNo || '',
        };
      })
    );
    setSelectedFamilyUniqueId('');
    setSelectedBeneficiaryUniqueId('');
    setShowMultiPicker(false);
    setMultiCheckedIds([]);
    setCostAllocation({
      costCategoryId: t.costCategoryId || '',
      costCategoryName: t.costCategoryName || '',
      costCentreId: t.costCentreId || '',
      costCentreName: t.costCentreName || '',
    });
    onShowEntryForm?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      handleEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
  }, [externalEditRecord]);

  const resetForm = () => {
    setIsEditing(false);
    setEditId(null);
    setFormError(null);
    setProjectGeo(EMPTY_PROJECT_GEO);
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setMeetingId(generateUniqueMeetingId(existingMeetingIds));
    setCluster('');
    setGramPanchayat('');
    setVillage('');
    setTheme('');
    setActivityName('');
    setDateOfTrainingMeeting('');
    setYear('');
    setMonth('');
    setBeneficiaryType('Direct');
    setAgenda('');
    setRemarks('');
    setParticipants([]);
    setSelectedFamilyUniqueId('');
    setSelectedBeneficiaryUniqueId('');
    setBeneficiarySearch('');
    setShowMultiPicker(false);
    setMultiCheckedIds([]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const missingGeoFields: string[] = [];
    if (!projectGeo.organizationId?.trim()) missingGeoFields.push('Organization');
    if (!projectGeo.projectId?.trim()) missingGeoFields.push('Project Name');
    if (!projectGeo.stateName?.trim()) missingGeoFields.push('State');
    if (!projectGeo.districtName?.trim()) missingGeoFields.push('District');
    if (!projectGeo.tehsilName?.trim()) missingGeoFields.push('Tehsil');
    if (!projectGeo.blockName?.trim()) missingGeoFields.push('Block');
    if (!(projectGeo.clusterName || cluster).trim()) missingGeoFields.push('Cluster');
    if (!(projectGeo.gramPanchayat || gramPanchayat).trim()) {
      missingGeoFields.push('Gram Panchayat');
    }
    if (!(projectGeo.villageName || village).trim()) missingGeoFields.push('Village');
    if (missingGeoFields.length > 0) {
      setFormError(
        `Please select all required Project & Geography Selection fields: ${missingGeoFields.join(', ')}.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!activityName.trim() || !dateOfTrainingMeeting) {
      setFormError('Activity / Meeting Name and Date are required.');
      return;
    }
    if (!agenda.trim()) {
      setFormError('Please enter the Meeting Agenda.');
      return;
    }
    if (participants.length === 0) {
      setFormError(
        'Please select and add at least one Beneficiary using the Beneficiary Unique ID linked dropdown.'
      );
      return;
    }

    const cleanMeetingId = isValidMeetingId(meetingId)
      ? meetingId.trim().toUpperCase()
      : generateUniqueMeetingId(existingMeetingIds);

    const derivedPeriod = deriveYearMonthFromDate(dateOfTrainingMeeting);
    const resolvedYear =
      derivedPeriod.fyYear || formatYearFY(year, dateOfTrainingMeeting);
    const resolvedMonth = derivedPeriod.month || month || undefined;

    // Ensure every participant's Family ID, Name, Father/Husband Name, Gender, Category, Hamlet / Tola, Aadhaar & Mobile stay linked to Master if present
    const linkedParticipants: TrainingParticipant[] = participants.map((p) => {
      const master = beneficiaryLookup.get(p.uniqueId.trim().toLowerCase());
      return {
        familyUniqueId: (getBeneficiaryFamilyId(master) || p.familyUniqueId || '').trim() || undefined,
        uniqueId: master?.uniqueId || p.uniqueId.trim(),
        nameOfParticipant: master?.name || p.nameOfParticipant.trim(),
        fatherHusbandName: master?.fatherHusbandName || p.fatherHusbandName.trim(),
        gender: master?.gender || p.gender,
        category: (master?.category || p.category || '').trim() || undefined,
        hamletTola: (master?.hamletTola || p.hamletTola || '').trim() || undefined,
        aadhaarNo: (p.aadhaarNo || master?.aadhaarNo || '').trim() || undefined,
        mobileNo: (p.mobileNo || master?.mobileNo || '').trim() || undefined,
        village: p.village || master?.village || village,
        beneficiaryType: p.beneficiaryType || beneficiaryType,
      };
    });

    const primary = linkedParticipants[0];
    setFormError(null);

    const trainingData: Form2TrainingMeeting = {
      id: isEditing && editId ? editId : generateId(),
      meetingId: cleanMeetingId,
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || undefined,
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || undefined,
      clusterName: projectGeo.clusterName || cluster.trim() || undefined,
      cluster: cluster.trim() || projectGeo.clusterName || '',
      gramPanchayat: gramPanchayat.trim(),
      village,
      uniqueId: primary.uniqueId,
      nameOfParticipant: primary.nameOfParticipant,
      fatherHusbandName: primary.fatherHusbandName,
      gender: primary.gender,
      aadhaarNo: primary.aadhaarNo || '',
      mobileNo: primary.mobileNo || '',
      participants: linkedParticipants,
      participantCount: linkedParticipants.length,
      theme: theme.trim(),
      activityName: activityName.trim(),
      dateOfTrainingMeeting,
      entryDate: dateOfTrainingMeeting,
      year: resolvedYear,
      month: resolvedMonth,
      beneficiaryType,
      agenda: agenda.trim(),
      remarks: remarks.trim() || undefined,
      costCategoryId: costAllocation.costCategoryId || undefined,
      costCategoryName: costAllocation.costCategoryName || undefined,
      costCentreId: costAllocation.costCentreId || undefined,
      costCentreName: costAllocation.costCentreName || undefined,
      createdAt:
        isEditing && editId
          ? trainings.find((tr) => tr.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(trainingData);
    } else {
      onAdd(trainingData);
    }
    resetForm();
  };

  // Distinct filter options derived from saved meetings
  const filterOptions = useMemo(() => {
    const villages = Array.from(
      new Set(trainings.map((t) => (t.village || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    const themes = Array.from(
      new Set(trainings.map((t) => (t.theme || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    const activities = Array.from(
      new Set(trainings.map((t) => (t.activityName || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    const years = normalizeYearDropdownOptions(
      trainings.map((t) => formatYearFY(t.year, t.dateOfTrainingMeeting)).filter(Boolean),
      YEAR_OPTIONS
    );
    return { villages, themes, activities, years };
  }, [trainings]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filterYear !== 'ALL') count++;
    if (filterVillage !== 'ALL') count++;
    if (filterTheme !== 'ALL') count++;
    if (filterActivity !== 'ALL') count++;
    if (filterType !== 'ALL') count++;
    if (filterGender !== 'ALL') count++;
    if (filterDateFrom) count++;
    if (filterDateTo) count++;
    return count;
  }, [
    filterYear,
    filterVillage,
    filterTheme,
    filterActivity,
    filterType,
    filterGender,
    filterDateFrom,
    filterDateTo,
  ]);

  const clearAllTableFilters = () => {
    setSearchTerm('');
    setFilterYear('ALL');
    setFilterVillage('ALL');
    setFilterTheme('ALL');
    setFilterActivity('ALL');
    setFilterType('ALL');
    setFilterGender('ALL');
    setFilterDateFrom('');
    setFilterDateTo('');
  };

  const filteredMeetings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return trainings.filter((t) => {
      const mId = getDisplayMeetingId(t);
      const list = getMeetingParticipants(t);
      const fy = formatYearFY(t.year, t.dateOfTrainingMeeting);

      if (filterYear !== 'ALL' && fy !== filterYear) return false;
      if (filterVillage !== 'ALL' && t.village !== filterVillage) return false;
      if (filterTheme !== 'ALL' && t.theme !== filterTheme) return false;
      if (filterActivity !== 'ALL' && t.activityName !== filterActivity) return false;
      if (filterType !== 'ALL' && t.beneficiaryType !== filterType) return false;
      if (filterGender !== 'ALL' && !list.some((p) => p.gender === filterGender)) return false;
      if (filterDateFrom && (t.dateOfTrainingMeeting || '') < filterDateFrom) return false;
      if (filterDateTo && (t.dateOfTrainingMeeting || '') > filterDateTo) return false;

      if (!q) return true;
      const haystack = [
        mId,
        t.village,
        t.gramPanchayat,
        t.cluster,
        t.theme,
        t.activityName,
        t.agenda,
        t.remarks || '',
        t.costCategoryName || '',
        t.costCentreName || '',
        fy,
        ...list.flatMap((p) => {
          const master = beneficiaryLookup.get(p.uniqueId.trim().toLowerCase());
          return [
            p.familyUniqueId || getBeneficiaryFamilyId(master),
            p.uniqueId,
            p.nameOfParticipant,
            p.fatherHusbandName,
            p.aadhaarNo || '',
            p.mobileNo || '',
          ];
        }),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    trainings,
    searchTerm,
    filterYear,
    filterVillage,
    filterTheme,
    filterActivity,
    filterType,
    filterGender,
    filterDateFrom,
    filterDateTo,
  ]);

  const totalFilteredAttendees = useMemo(
    () =>
      filteredMeetings.reduce((acc, m) => acc + getMeetingParticipants(m).length, 0),
    [filteredMeetings]
  );

  const totalPages = Math.max(1, Math.ceil(filteredMeetings.length / MEETINGS_PER_PAGE));

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    filterYear,
    filterVillage,
    filterTheme,
    filterActivity,
    filterType,
    filterGender,
    filterDateFrom,
    filterDateTo,
  ]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedMeetings = useMemo(() => {
    const start = (currentPage - 1) * MEETINGS_PER_PAGE;
    return filteredMeetings.slice(start, start + MEETINGS_PER_PAGE);
  }, [filteredMeetings, currentPage]);

  const paginationPageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | 'ellipsis'> = [1];
    if (currentPage > 3) pages.push('ellipsis');
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (currentPage < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [totalPages, currentPage]);

  const rosterStats = useMemo(() => {
    let male = 0;
    let female = 0;
    let other = 0;
    let direct = 0;
    let indirect = 0;
    for (const p of participants) {
      if (p.gender === 'Male') male++;
      else if (p.gender === 'Female') female++;
      else other++;
      if ((p.beneficiaryType || beneficiaryType) === 'Indirect') indirect++;
      else direct++;
    }
    return { total: participants.length, male, female, other, direct, indirect };
  }, [participants, beneficiaryType]);

  const handleExportMeetingsCSV = () => {
    const exportRows: Record<string, any>[] = [];
    for (const m of filteredMeetings) {
      const mId = getDisplayMeetingId(m);
      const fy = formatYearFY(m.year, m.dateOfTrainingMeeting);
      const list = getMeetingParticipants(m);
      if (list.length === 0) {
        exportRows.push({
          'Meeting Unique ID (Alphanumeric)': mId,
          Date: m.dateOfTrainingMeeting,
          Year: fy,
          Month: m.month || '',
          Village: m.village,
          'Gram Panchayat': m.gramPanchayat,
          Cluster: m.cluster,
          Theme: m.theme,
          'Activity / Meeting': m.activityName,
          Agenda: m.agenda,
          'Total Beneficiaries': 0,
          'Family Unique ID': '',
          'Beneficiary Unique ID': '',
          'Beneficiary Name': '',
          'Father / Husband Name': '',
          Gender: '',
          Category: '',
          'Hamlet / Tola': '',
          'Aadhaar No': '',
          'Mobile No': '',
          'User Group Type': m.beneficiaryType,
          Remarks: m.remarks || '',
          'Cost Category': m.costCategoryName || '',
          'Cost Centre': m.costCentreName || '',
        });
      } else {
        list.forEach((p, idx) => {
          const master = beneficiaryLookup.get(p.uniqueId.trim().toLowerCase());
          exportRows.push({
            'Meeting Unique ID (Alphanumeric)': mId,
            Date: m.dateOfTrainingMeeting,
            Year: fy,
            Month: m.month || '',
            Village: m.village,
            'Gram Panchayat': m.gramPanchayat,
            Cluster: m.cluster,
            Theme: m.theme,
            'Activity / Meeting': m.activityName,
            Agenda: m.agenda,
            'Total Beneficiaries': list.length,
            'Participant Sr. No.': idx + 1,
            'Family Unique ID': p.familyUniqueId || getBeneficiaryFamilyId(master) || '',
            'Beneficiary Unique ID': p.uniqueId,
            'Beneficiary Name': p.nameOfParticipant,
            'Father / Husband Name': p.fatherHusbandName,
            Gender: p.gender,
            Category: p.category || master?.category || '',
            'Hamlet / Tola': p.hamletTola || master?.hamletTola || '',
            'Aadhaar No': p.aadhaarNo || '',
            'Mobile No': p.mobileNo || '',
            'User Group Type': p.beneficiaryType || m.beneficiaryType,
            Remarks: m.remarks || '',
            'Cost Category': m.costCategoryName || '',
            'Cost Centre': m.costCentreName || '',
          });
        });
      }
    }
    onExportCSV(exportRows);
  };

  const pageStartIndex =
    filteredMeetings.length === 0 ? 0 : (currentPage - 1) * MEETINGS_PER_PAGE + 1;
  const pageEndIndex = Math.min(currentPage * MEETINGS_PER_PAGE, filteredMeetings.length);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Entry Form Panel */}
      {!hideEntryForm && (
        <div
          className={`${
            hideSummaryTable ? 'lg:col-span-12' : 'lg:col-span-5'
          } bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden`}
        >
          <div className="bg-[#B8CDFA] px-6 py-4 border-b border-blue-300/70 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/85 flex items-center justify-center text-indigo-700 shadow-sm shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {isEditing ? 'Edit Meeting Form' : 'Trainings & Meetings Entry Form'}
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Form 2: Record one meeting with multiple linked beneficiaries and an alphanumeric Meeting ID.
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Form 2: Trainings & Meetings"
              fields={DROPDOWN_MANAGER_FIELDS}
            />
          </div>

          <div className="p-6">

          {formError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
              <button type="button" onClick={() => setFormError(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Alphanumeric Unique Meeting ID Bar */}
          <div className="mb-5 p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold text-indigo-900 flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-indigo-600" />
                <span>Meeting Unique ID (6-Char Alphanumeric)</span>
              </div>
              <p className="text-[11px] text-indigo-700/80 mt-0.5">
                Auto-assigned unique alphanumeric reference ID for this training/meeting form.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={meetingId}
                readOnly
                className="w-28 px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-center font-mono tabular-nums text-base font-bold tracking-widest uppercase text-indigo-900 focus:outline-none"
                aria-label="Alphanumeric Unique Meeting ID"
              />
              {!isEditing && (
                <button
                  type="button"
                  onClick={() =>
                    setMeetingId(
                      generateUniqueMeetingId([...existingMeetingIds, meetingId])
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
                  title="Generate a new alphanumeric Meeting ID"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>New ID</span>
                </button>
              )}
            </div>
          </div>

          <ProjectGeoLinkSelector
            value={projectGeo}
            onChange={handleProjectGeoChange}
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

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Schedule & Meeting Metadata */}
            <DatePeriodPicker
              year={year}
              month={month}
              date={dateOfTrainingMeeting}
              onChangeYear={setYear}
              onChangeMonth={setMonth}
              onChangeDate={setDateOfTrainingMeeting}
              dateLabel="Training / Meeting Date"
              requireDate
              lockYearMonth
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="training_theme"
                label="Theme"
                value={theme}
                onChange={(nextTheme) => {
                  setTheme(nextTheme);
                  const cleanNextTheme = nextTheme.trim().toLowerCase();
                  if (!cleanNextTheme) return;
                  const matchedEntry = Object.entries(THEME_TRAINING_ACTIVITIES).find(
                    ([k]) => k.toLowerCase() === cleanNextTheme
                  );
                  const builtInAllowed = matchedEntry ? matchedEntry[1] : [];
                  const customAllowed = customActivitiesByTheme.get(cleanNextTheme) || [];
                  const allowedActivities = [...builtInAllowed, ...customAllowed];
                  const isCurrentAllowed = allowedActivities.some(
                    (act) => act.toLowerCase() === activityName.trim().toLowerCase()
                  );
                  if (!isCurrentAllowed) {
                    setActivityName(
                      allowedActivities.length === 1 ? allowedActivities[0] : ''
                    );
                  }
                }}
                defaultOptions={DEFAULT_TRAINING_THEMES}
                accentRingClass="focus:ring-indigo-500"
              />

              <ManagedDropdown
                fieldKey="training_activity"
                label="Activity / Meeting Name"
                value={activityName}
                onChange={(nextActivity) => {
                  setActivityName(nextActivity);
                  const cleanActLower = nextActivity.trim().toLowerCase();
                  const linkedTheme =
                    ACTIVITY_TO_THEME[nextActivity.trim()] ||
                    customActivityToTheme.get(cleanActLower);
                  if (linkedTheme) {
                    setTheme(linkedTheme);
                  }
                }}
                defaultOptions={defaultActivityOptionsForTheme}
                required
                placeholder="Select Training / Meeting"
                accentRingClass="focus:ring-indigo-500"
                parentLink={{
                  parentFieldKey: 'training_theme',
                  parentLabel: 'Theme',
                  parentValue: theme,
                  parentDefaultOptions: DEFAULT_TRAINING_THEMES,
                  onParentChange: setTheme,
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Default User Group Type
              </label>
              <select
                value={beneficiaryType}
                onChange={(e) =>
                  setBeneficiaryType(e.target.value === 'Indirect' ? 'Indirect' : 'Direct')
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Direct">Direct</option>
                <option value="Indirect">Indirect</option>
              </select>
            </div>

            {/* Multi-Beneficiary Selection Section */}
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-emerald-600" />
                    <span>
                      Link Beneficiaries to This Meeting <span className="text-rose-500">*</span>
                    </span>
                  </h3>
                  <p className="text-[11px] text-emerald-800/80 mt-0.5">
                    Select Family Unique ID or Beneficiary Unique ID to auto-link Name, Father/Husband Name, Gender, Category, Hamlet / Tola, Aadhaar No. &amp; Mobile No.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeAllProjectVillages}
                      onChange={(e) => setIncludeAllProjectVillages(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>All project villages</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowMultiPicker((prev) => !prev)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                      showMultiPicker
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>{showMultiPicker ? 'Close Multi-Select' : 'Multi-Select Beneficiaries'}</span>
                  </button>
                </div>
              </div>

              {/* Quick search filter for linked dropdown */}
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={beneficiarySearch}
                    onChange={(e) => setBeneficiarySearch(e.target.value)}
                    placeholder="Filter by Family Unique ID, Beneficiary ID, name, father/husband, village, Aadhaar or mobile..."
                    className="w-full pl-3 pr-8 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  {beneficiarySearch && (
                    <button
                      type="button"
                      onClick={() => setBeneficiarySearch('')}
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Linked Family & Beneficiary Unique ID Dropdowns + Auto-linked Read-only Fields */}
              <div className="p-3 bg-white rounded-xl border border-emerald-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Family Unique ID (Linked · {familyDropdownOptions.length})
                    </label>
                    <select
                      value={selectedFamilyUniqueId}
                      onChange={(e) => {
                        const nextFam = e.target.value;
                        setSelectedFamilyUniqueId(nextFam);
                        if (!nextFam) {
                          setSelectedBeneficiaryUniqueId('');
                          return;
                        }
                        const members = geoScopedBeneficiaries.filter(
                          (b) =>
                            getBeneficiaryFamilyId(b).trim().toLowerCase() ===
                            nextFam.trim().toLowerCase()
                        );
                        if (members.length === 1) {
                          setSelectedBeneficiaryUniqueId(members[0].uniqueId);
                        } else if (
                          !members.some(
                            (m) =>
                              m.uniqueId.trim().toLowerCase() ===
                              selectedBeneficiaryUniqueId.trim().toLowerCase()
                          )
                        ) {
                          setSelectedBeneficiaryUniqueId('');
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">-- All Families --</option>
                      {familyDropdownOptions.map((f) => (
                        <option key={f.familyId} value={f.familyId}>
                          {f.familyId} — {f.headName} ({f.count}{' '}
                          {f.count === 1 ? 'member' : 'members'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Beneficiary Unique ID (Linked · {dropdownFilteredBeneficiaries.length})
                    </label>
                    <select
                      value={selectedBeneficiaryUniqueId}
                      onChange={(e) => {
                        const nextUid = e.target.value;
                        setSelectedBeneficiaryUniqueId(nextUid);
                        if (nextUid) {
                          const matched = beneficiaryLookup.get(nextUid.trim().toLowerCase());
                          const famId = getBeneficiaryFamilyId(matched);
                          if (famId) setSelectedFamilyUniqueId(famId);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">-- Select Beneficiary Unique ID --</option>
                      {dropdownFilteredBeneficiaries.map((b) => {
                        const isAdded = alreadyAddedKeys.has(b.uniqueId.trim().toLowerCase());
                        const famId = getBeneficiaryFamilyId(b);
                        return (
                          <option key={b.id} value={b.uniqueId} disabled={isAdded}>
                            #{b.uniqueId}
                            {famId ? ` [Fam: ${famId}]` : ''} — {b.name} (Rel:{' '}
                            {b.fatherHusbandName || 'N/A'} · {b.gender}
                            {b.category ? ` · ${b.category}` : ''}
                            {b.hamletTola ? ` · ${b.hamletTola}` : ''} · {b.village})
                            {isAdded ? ' [Added]' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      onClick={handleAddSingleLinkedBeneficiary}
                      disabled={!selectedLinkedBeneficiary}
                      className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add to Meeting</span>
                    </button>
                  </div>
                </div>

                {/* Auto-linked preview fields from selected Unique ID */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Family Unique ID (Linked)
                    </label>
                    <input
                      type="text"
                      value={
                        getBeneficiaryFamilyId(selectedLinkedBeneficiary) ||
                        selectedFamilyUniqueId ||
                        ''
                      }
                      readOnly
                      placeholder="Auto-filled from Beneficiary"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs font-semibold text-indigo-800 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Beneficiary Name (Linked)
                    </label>
                    <input
                      type="text"
                      value={selectedLinkedBeneficiary?.name || ''}
                      readOnly
                      placeholder="Auto-filled from Unique ID"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Father / Husband Name (Linked)
                    </label>
                    <input
                      type="text"
                      value={selectedLinkedBeneficiary?.fatherHusbandName || ''}
                      readOnly
                      placeholder="Auto-filled from Unique ID"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Gender (Linked)
                    </label>
                    <input
                      type="text"
                      value={selectedLinkedBeneficiary?.gender || ''}
                      readOnly
                      placeholder="Auto-filled from Unique ID"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 cursor-not-allowed"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Category (Linked)
                    </label>
                    <input
                      type="text"
                      value={selectedLinkedBeneficiary?.category || ''}
                      readOnly
                      placeholder="Auto-filled from Unique ID"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Hamlet / Tola (Linked)
                    </label>
                    <input
                      type="text"
                      value={selectedLinkedBeneficiary?.hamletTola || ''}
                      readOnly
                      placeholder="Auto-filled from Unique ID"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Aadhaar Number (Linked)
                    </label>
                    <input
                      type="text"
                      value={selectedLinkedBeneficiary?.aadhaarNo || ''}
                      readOnly
                      placeholder="Auto-filled from Unique ID"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-700 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Mobile Number (Linked)
                    </label>
                    <input
                      type="text"
                      value={selectedLinkedBeneficiary?.mobileNo || ''}
                      readOnly
                      placeholder="Auto-filled from Unique ID"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-700 cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              {/* Multi-Select Checkbox Drawer */}
              {showMultiPicker && (
                <div className="p-3 rounded-xl border border-emerald-300 bg-white space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-800">
                      Check Multiple Beneficiaries ({multiCheckedIds.length} selected)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const available = dropdownFilteredBeneficiaries
                            .filter((b) => !alreadyAddedKeys.has(b.uniqueId.trim().toLowerCase()))
                            .map((b) => b.uniqueId);
                          setMultiCheckedIds(available);
                        }}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        Select All ({dropdownFilteredBeneficiaries.filter((b) => !alreadyAddedKeys.has(b.uniqueId.trim().toLowerCase())).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setMultiCheckedIds([])}
                        className="text-[11px] font-semibold text-slate-500 hover:underline"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={handleAddMultiCheckedBeneficiaries}
                        disabled={multiCheckedIds.length === 0}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold transition whitespace-nowrap"
                      >
                        Add {multiCheckedIds.length || ''} Selected
                      </button>
                    </div>
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                    {dropdownFilteredBeneficiaries.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">
                        No matching beneficiaries in Beneficiary Register for current filter.
                      </p>
                    ) : (
                      dropdownFilteredBeneficiaries.map((b) => {
                        const alreadyAdded = alreadyAddedKeys.has(b.uniqueId.trim().toLowerCase());
                        const isChecked = multiCheckedIds.includes(b.uniqueId);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => handleToggleMultiCheck(b.uniqueId)}
                            className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 text-xs transition ${
                              alreadyAdded
                                ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                                : isChecked
                                  ? 'bg-emerald-50 text-emerald-950'
                                  : 'hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {alreadyAdded ? (
                                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : isChecked ? (
                                <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <div className="min-w-0 truncate">
                                <span className="font-mono font-bold text-emerald-800 mr-2">
                                  #{b.uniqueId}
                                </span>
                                {getBeneficiaryFamilyId(b) && (
                                  <span className="font-mono text-[11px] font-semibold text-indigo-700 mr-2">
                                    [Fam: {getBeneficiaryFamilyId(b)}]
                                  </span>
                                )}
                                <span className="font-semibold">{b.name}</span>
                                <span className="text-slate-500 ml-2">
                                  · {b.fatherHusbandName || 'N/A'}
                                  {b.category ? ` · ${b.category}` : ''}
                                  {b.hamletTola ? ` · ${b.hamletTola}` : ''} · {b.village}
                                </span>
                              </div>
                            </div>
                            <span className="text-[11px] font-medium text-slate-600 shrink-0">
                              {alreadyAdded ? 'Added' : b.gender}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Selected Meeting Beneficiaries Roster Table */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    Meeting Attendance Roster ({rosterStats.total} beneficiaries)
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Male: {rosterStats.male} · Female: {rosterStats.female}
                    {rosterStats.other > 0 ? ` · Other: ${rosterStats.other}` : ''}
                  </div>
                </div>

                {participants.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No beneficiaries added yet. Choose a Beneficiary Unique ID above or click Multi-Select Beneficiaries.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                        <tr>
                          <th className="px-2.5 py-2 font-semibold w-8">#</th>
                          <th className="px-2.5 py-2 font-semibold">Family Unique ID</th>
                          <th className="px-2.5 py-2 font-semibold">Beneficiary Unique ID</th>
                          <th className="px-2.5 py-2 font-semibold">Beneficiary Name</th>
                          <th className="px-2.5 py-2 font-semibold">Father / Husband Name</th>
                          <th className="px-2.5 py-2 font-semibold">Gender</th>
                          <th className="px-2.5 py-2 font-semibold">Category</th>
                          <th className="px-2.5 py-2 font-semibold">Hamlet / Tola</th>
                          <th className="px-2.5 py-2 font-semibold">Aadhaar No.</th>
                          <th className="px-2.5 py-2 font-semibold">Mobile No.</th>
                          <th className="px-2.5 py-2 font-semibold">Type</th>
                          <th className="px-2.5 py-2 text-right font-semibold">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {participants.map((row, idx) => {
                          const master = beneficiaryLookup.get(
                            row.uniqueId.trim().toLowerCase()
                          );
                          const displayFamilyId =
                            row.familyUniqueId || getBeneficiaryFamilyId(master) || '—';
                          const displayCategory = row.category || master?.category || '—';
                          const displayHamlet = row.hamletTola || master?.hamletTola || '—';
                          return (
                          <tr key={`${row.uniqueId}-${idx}`} className="hover:bg-slate-50/70">
                            <td className="px-2.5 py-2 font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="px-2.5 py-2 font-mono font-semibold text-indigo-800 whitespace-nowrap">
                              {displayFamilyId}
                            </td>
                            <td className="px-2.5 py-2 min-w-[165px]">
                              <select
                                value={row.uniqueId}
                                onChange={(e) =>
                                  handleChangeRowBeneficiaryByUniqueId(idx, e.target.value)
                                }
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono text-[11px] font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              >
                                {!beneficiaryLookup.has(row.uniqueId.trim().toLowerCase()) && (
                                  <option value={row.uniqueId}>#{row.uniqueId}</option>
                                )}
                                {geoScopedBeneficiaries.map((b) => (
                                  <option key={b.id} value={b.uniqueId}>
                                    #{b.uniqueId} — {b.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-2.5 py-2 font-semibold text-slate-900 whitespace-nowrap">
                              {row.nameOfParticipant}
                            </td>
                            <td className="px-2.5 py-2 text-slate-600 whitespace-nowrap">
                              {row.fatherHusbandName || '—'}
                            </td>
                            <td className="px-2.5 py-2 text-slate-700 whitespace-nowrap">
                              {row.gender}
                            </td>
                            <td className="px-2.5 py-2 text-slate-700 whitespace-nowrap">
                              {displayCategory}
                            </td>
                            <td className="px-2.5 py-2 text-slate-600 whitespace-nowrap">
                              {displayHamlet}
                            </td>
                            <td className="px-2.5 py-2 min-w-[125px]">
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={14}
                                value={row.aadhaarNo || ''}
                                onChange={(e) =>
                                  handleUpdateParticipantRow(idx, { aadhaarNo: e.target.value })
                                }
                                placeholder="Aadhaar No."
                                className="w-full px-2 py-1 rounded border border-slate-200 text-[11px] font-mono text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="px-2.5 py-2 min-w-[108px]">
                              <input
                                type="tel"
                                maxLength={15}
                                value={row.mobileNo || ''}
                                onChange={(e) =>
                                  handleUpdateParticipantRow(idx, { mobileNo: e.target.value })
                                }
                                placeholder="Mobile No."
                                className="w-full px-2 py-1 rounded border border-slate-200 text-[11px] font-mono text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="px-2.5 py-2">
                              <select
                                value={row.beneficiaryType || beneficiaryType}
                                onChange={(e) =>
                                  handleUpdateParticipantRow(idx, {
                                    beneficiaryType:
                                      e.target.value === 'Indirect' ? 'Indirect' : 'Direct',
                                  })
                                }
                                className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-700"
                              >
                                <option value="Direct">Direct</option>
                                <option value="Indirect">Indirect</option>
                              </select>
                            </td>
                            <td className="px-2.5 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveParticipantRow(idx)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded transition"
                                title="Remove participant"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Agenda of Training / Meeting <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder="Provide a detailed description of topics covered in this meeting..."
                rows={3}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Remarks / Key Decisions
              </label>
              <textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Outcome, next actions, feedback..."
                rows={2}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="pt-2 flex gap-3">
              {isEditing && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 py-2.5 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-semibold transition whitespace-nowrap"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isEditing
                    ? `Update Meeting Form (#${meetingId})`
                    : `Save Meeting Form (${participants.length} Beneficiaries)`}
                </span>
              </button>
            </div>
          </form>
          </div>
        </div>
      )}

      {/* Show Table / Saved Meetings Section */}
      {!hideSummaryTable && (
        <div
          className={`${
            hideEntryForm ? 'lg:col-span-12' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden`}
        >
          {/* Section Header + View Mode Switcher + Filter Toggle + Export */}
          <div className="bg-[#CDCEFD] px-6 py-4 border-b border-indigo-200/80 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/85 flex items-center justify-center text-indigo-700 shadow-sm shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Trainings &amp; Meetings Register
                </h2>
                <p className="text-xs text-slate-700 mt-0.5 font-mono tabular-nums">
                  {filteredMeetings.length} meeting(s) · {totalFilteredAttendees} total beneficiary
                  attendance · Max {MEETINGS_PER_PAGE} meetings per page
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Form View vs Tabular View Segmented Toggle */}
              <div
                className="flex items-center gap-1 p-1 bg-white/70 rounded-lg border border-[#5A84D4]/40"
                role="tablist"
                aria-label="Meetings view mode"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('form')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                    viewMode === 'form'
                      ? 'bg-[#5A84D4] text-white shadow-sm'
                      : 'bg-[#5A84D4]/15 text-[#2B509A] hover:bg-[#5A84D4]/25'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Form View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                    viewMode === 'table'
                      ? 'bg-[#5A84D4] text-white shadow-sm'
                      : 'bg-[#5A84D4]/15 text-[#2B509A] hover:bg-[#5A84D4]/25'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Tabular View</span>
                </button>
              </div>

              {/* Filtering View Toggle */}
              <button
                type="button"
                onClick={() => setShowFilterPanel((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                  showFilterPanel || activeFilterCount > 0
                    ? 'bg-[#5A84D4] border-[#4973C4] text-white shadow-sm hover:bg-[#4973C4]'
                    : 'bg-white/80 border-[#5A84D4]/50 text-[#2B509A] hover:bg-white'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>
                  Filtering View{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportMeetingsCSV}
                disabled={filteredMeetings.length === 0}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="p-6 space-y-5">
          {/* Search & Filtering View Panel */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  placeholder="Search by Alphanumeric Meeting ID, Beneficiary Unique ID, participant name, village, theme, activity or agenda..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {showFilterPanel && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <LayoutList className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Filtering View Controls</span>
                  </div>
                  {(activeFilterCount > 0 || searchTerm) && (
                    <button
                      type="button"
                      onClick={clearAllTableFilters}
                      className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset All Filters</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Financial Year
                    </label>
                    <select
                      value={filterYear}
                      onChange={(e) => setFilterYear(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    >
                      <option value="ALL">All Years (2020-21 to 2050-51)</option>
                      {filterOptions.years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Village
                    </label>
                    <select
                      value={filterVillage}
                      onChange={(e) => setFilterVillage(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    >
                      <option value="ALL">All Villages</option>
                      {filterOptions.villages.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Theme
                    </label>
                    <select
                      value={filterTheme}
                      onChange={(e) => setFilterTheme(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    >
                      <option value="ALL">All Themes</option>
                      {filterOptions.themes.map((th) => (
                        <option key={th} value={th}>
                          {th}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Activity / Meeting
                    </label>
                    <select
                      value={filterActivity}
                      onChange={(e) => setFilterActivity(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    >
                      <option value="ALL">All Activities</option>
                      {filterOptions.activities.map((act) => (
                        <option key={act} value={act}>
                          {act}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      User Group Type
                    </label>
                    <select
                      value={filterType}
                      onChange={(e) =>
                        setFilterType(e.target.value as 'ALL' | 'Direct' | 'Indirect')
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    >
                      <option value="ALL">All Types</option>
                      <option value="Direct">Direct</option>
                      <option value="Indirect">Indirect</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Participant Gender
                    </label>
                    <select
                      value={filterGender}
                      onChange={(e) =>
                        setFilterGender(
                          e.target.value as 'ALL' | 'Male' | 'Female' | 'Other'
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    >
                      <option value="ALL">All Genders</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={filterDateFrom}
                      onChange={(e) => setFilterDateFrom(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      To Date
                    </label>
                    <input
                      type="date"
                      value={filterDateTo}
                      onChange={(e) => setFilterDateTo(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Empty State */}
          {filteredMeetings.length === 0 ? (
            <div className="py-14 px-6 text-center border border-dashed border-slate-200 rounded-xl space-y-2.5">
              <Users className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                No training or meeting forms match your filters
              </p>
              <p className="text-xs text-slate-500">
                {activeFilterCount > 0 || searchTerm
                  ? 'Clear one or more filters to view saved meetings.'
                  : 'Create a meeting entry on the form to get started.'}
              </p>
              {(activeFilterCount > 0 || searchTerm) && (
                <button
                  type="button"
                  onClick={clearAllTableFilters}
                  className="mt-1 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : viewMode === 'form' ? (
            /* FORM VIEW: Each meeting displayed as a full structured Meeting Form */
            <div className="space-y-5">
              {paginatedMeetings.map((meeting) => {
                const mId = getDisplayMeetingId(meeting);
                const list = getMeetingParticipants(meeting);
                const fy = formatYearFY(meeting.year, meeting.dateOfTrainingMeeting);

                return (
                  <article
                    key={meeting.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    {/* Meeting Form Header */}
                    <div className="px-4 py-3 bg-[#C6D9FC] border-b border-blue-300/70 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                          <span className="font-mono tabular-nums font-bold text-indigo-900">
                            Meeting ID #{mId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {meeting.dateOfTrainingMeeting || '—'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-800">{fy || '—'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{meeting.beneficiaryType}</span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900">
                          {meeting.activityName}
                          {meeting.theme ? (
                            <span className="font-normal text-slate-700"> · {meeting.theme}</span>
                          ) : null}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setViewingRecord(meeting)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
                          title="Open Full Form Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Form</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit(meeting)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
                          title="Edit Meeting"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(meeting)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-700 inline-flex items-center gap-0.5 transition"
                          title="Delete Meeting (requires Arithmetic CAPTCHA)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <CaptchaLockIndicator size="xs" />
                        </button>
                      </div>
                    </div>

                    {/* Meeting Form Body: Geography + Agenda + Embedded Beneficiaries Roster */}
                    <div className="p-4 space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <div className="text-[10px] font-semibold text-slate-400">
                            Project &amp; Geography
                          </div>
                          <div className="font-semibold text-slate-800 mt-0.5">
                            {meeting.village}
                            {meeting.gramPanchayat ? ` · GP ${meeting.gramPanchayat}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {[
                              meeting.cluster || meeting.clusterName,
                              meeting.blockName,
                              meeting.districtName,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <div className="text-[10px] font-semibold text-slate-400">
                            Agenda &amp; Outcomes
                          </div>
                          <p className="text-slate-700 mt-0.5 leading-relaxed">
                            {meeting.agenda || '—'}
                          </p>
                          {meeting.remarks && (
                            <p className="text-[11px] text-slate-500 mt-1">
                              Remarks: {meeting.remarks}
                            </p>
                          )}
                          {(meeting.costCategoryName || meeting.costCentreName) && (
                            <div className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[11px] font-semibold">
                              <span>Cost Allocation:</span>
                              <span>
                                {[meeting.costCategoryName, meeting.costCentreName]
                                  .filter(Boolean)
                                  .join(' → ')}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Embedded Beneficiaries Table inside the Meeting Form */}
                      <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                          <span>Linked Beneficiaries ({list.length})</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            M: {list.filter((p) => p.gender === 'Male').length} · F:{' '}
                            {list.filter((p) => p.gender === 'Female').length}
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-white border-b border-slate-200 text-[11px] text-slate-500">
                                <th className="px-3 py-1.5 font-semibold w-10">#</th>
                                <th className="px-3 py-1.5 font-semibold">Family Unique ID</th>
                                <th className="px-3 py-1.5 font-semibold">Beneficiary Unique ID</th>
                                <th className="px-3 py-1.5 font-semibold">Beneficiary Name</th>
                                <th className="px-3 py-1.5 font-semibold">Father / Husband Name</th>
                                <th className="px-3 py-1.5 font-semibold">Gender</th>
                                <th className="px-3 py-1.5 font-semibold">Category</th>
                                <th className="px-3 py-1.5 font-semibold">Hamlet / Tola</th>
                                <th className="px-3 py-1.5 font-semibold">Aadhaar No.</th>
                                <th className="px-3 py-1.5 font-semibold">Mobile</th>
                                <th className="px-3 py-1.5 font-semibold">Type</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {list.map((p, idx) => {
                                const master = beneficiaryLookup.get(
                                  p.uniqueId.trim().toLowerCase()
                                );
                                return (
                                <tr key={`${p.uniqueId}-${idx}`} className="hover:bg-slate-50/60">
                                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-400">
                                    {idx + 1}
                                  </td>
                                  <td className="px-3 py-1.5 font-mono font-semibold text-indigo-800 whitespace-nowrap">
                                    {p.familyUniqueId || getBeneficiaryFamilyId(master) || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 font-mono font-semibold text-indigo-800 whitespace-nowrap">
                                    #{p.uniqueId || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 font-semibold text-slate-900 whitespace-nowrap">
                                    {p.nameOfParticipant}
                                  </td>
                                  <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">
                                    {p.fatherHusbandName || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                                    {p.gender}
                                  </td>
                                  <td className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                                    {p.category || master?.category || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">
                                    {p.hamletTola || master?.hamletTola || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 font-mono text-slate-600 whitespace-nowrap">
                                    {p.aadhaarNo || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 font-mono text-slate-600 whitespace-nowrap">
                                    {p.mobileNo || '—'}
                                  </td>
                                  <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">
                                    {p.beneficiaryType || meeting.beneficiaryType}
                                  </td>
                                </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* TABULAR VIEW: All meetings in high-density spreadsheet table */
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <th className="px-3 py-2.5 whitespace-nowrap">Meeting ID</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Date &amp; Year</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Village &amp; Cluster</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Theme &amp; Activity</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Beneficiaries</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Agenda</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedMeetings.map((t) => {
                    const mId = getDisplayMeetingId(t);
                    const summary = getMeetingParticipantSummary(t);
                    const fy = formatYearFY(t.year, t.dateOfTrainingMeeting);

                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3 py-2.5 font-mono tabular-nums font-bold text-indigo-800 whitespace-nowrap">
                          #{mId}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="font-mono tabular-nums text-slate-800 font-medium">
                            {t.dateOfTrainingMeeting || '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {fy || '—'} · {t.beneficiaryType}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900 whitespace-nowrap">
                            {t.village}
                          </div>
                          <div className="text-[11px] text-slate-500 whitespace-nowrap">
                            {[t.cluster || t.clusterName, t.gramPanchayat]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-indigo-900">{t.activityName}</div>
                          <div className="text-[11px] text-slate-500">{t.theme || '—'}</div>
                          {(t.costCategoryName || t.costCentreName) && (
                            <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[10px] font-semibold">
                              <span>Cost:</span>
                              <span>
                                {[t.costCategoryName, t.costCentreName].filter(Boolean).join(' → ')}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono tabular-nums font-bold text-emerald-800">
                            {summary.count} {summary.count === 1 ? 'beneficiary' : 'beneficiaries'}
                          </div>
                          <div
                            className="text-[11px] text-slate-600 max-w-[240px] truncate"
                            title={summary.participants
                              .map((p) => `#${p.uniqueId} ${p.nameOfParticipant}`)
                              .join(', ')}
                          >
                            {summary.namesPreview}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <p
                            className="text-[11px] text-slate-600 max-w-[220px] line-clamp-2"
                            title={t.agenda}
                          >
                            {t.agenda || '—'}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(t)}
                              className="p-1.5 bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded transition"
                              title="View Meeting Form"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit(t)}
                              className="p-1.5 bg-slate-50 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 rounded transition"
                              title="Edit Meeting"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDeleteModal(t)}
                              className="p-1.5 bg-slate-50 hover:bg-rose-50 text-slate-500 hover:text-rose-700 rounded inline-flex items-center gap-0.5 transition"
                              title="Delete Meeting (requires Arithmetic CAPTCHA)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Bar (Max 15 Meetings Per Page) */}
          {filteredMeetings.length > 0 && (
            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-slate-600 font-mono tabular-nums">
                Showing {pageStartIndex}–{pageEndIndex} of {filteredMeetings.length} meetings (Page{' '}
                {currentPage} of {totalPages})
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                {paginationPageNumbers.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`e-${idx}`} className="px-2 text-slate-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`min-w-[32px] px-2.5 py-1.5 rounded-lg border font-mono tabular-nums font-semibold transition ${
                        currentPage === item
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Full Meeting Form View Modal */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-[#C6D9FC] border-b border-blue-300/70 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-xs font-mono tabular-nums font-bold text-indigo-900">
                  Meeting ID #{getDisplayMeetingId(viewingRecord)} ·{' '}
                  {formatYearFY(viewingRecord.year, viewingRecord.dateOfTrainingMeeting) || '—'} ·{' '}
                  {viewingRecord.dateOfTrainingMeeting}
                </div>
                <h3 className="text-base font-bold text-slate-900 truncate mt-0.5">
                  {viewingRecord.activityName}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingRecord;
                    setViewingRecord(null);
                    handleEdit(target);
                  }}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Meeting Form</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingRecord(null)}
                  className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white/60 rounded-lg transition"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Structured Form Header Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    <span>Location &amp; Project</span>
                  </div>
                  <div className="font-bold text-slate-900 mt-1">{viewingRecord.village}</div>
                  <div className="text-slate-600 mt-0.5">
                    {[
                      viewingRecord.gramPanchayat ? `GP ${viewingRecord.gramPanchayat}` : '',
                      viewingRecord.cluster || viewingRecord.clusterName,
                      viewingRecord.blockName,
                      viewingRecord.districtName,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </div>
                  {viewingRecord.projectName && (
                    <div className="text-[11px] text-indigo-700 font-medium mt-1">
                      Project: {viewingRecord.projectName}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    <span>Theme &amp; Schedule</span>
                  </div>
                  <div className="font-bold text-slate-900 mt-1">
                    {viewingRecord.theme || 'General'}
                  </div>
                  <div className="text-slate-600 mt-0.5 font-mono tabular-nums">
                    Date: {viewingRecord.dateOfTrainingMeeting || '—'}
                  </div>
                  <div className="text-slate-600 font-mono tabular-nums">
                    Year: {formatYearFY(viewingRecord.year, viewingRecord.dateOfTrainingMeeting)} ·{' '}
                    {viewingRecord.beneficiaryType}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    <span>Attendance Summary</span>
                  </div>
                  {(() => {
                    const list = getMeetingParticipants(viewingRecord);
                    return (
                      <>
                        <div className="text-lg font-bold text-indigo-800 font-mono tabular-nums mt-1">
                          {list.length} Beneficiaries
                        </div>
                        <div className="text-slate-600 font-mono tabular-nums">
                          Male: {list.filter((p) => p.gender === 'Male').length} · Female:{' '}
                          {list.filter((p) => p.gender === 'Female').length}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500">
                    Agenda of Training / Meeting
                  </div>
                  <p className="text-slate-800 mt-1 whitespace-pre-wrap leading-relaxed">
                    {viewingRecord.agenda || '—'}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500">
                    Remarks / Key Decisions
                  </div>
                  <p className="text-slate-800 mt-1 whitespace-pre-wrap leading-relaxed">
                    {viewingRecord.remarks || '—'}
                  </p>
                  {(viewingRecord.costCategoryName || viewingRecord.costCentreName) && (
                    <div className="mt-2 pt-2 border-t border-slate-200/70 text-[11px] font-semibold text-indigo-800">
                      Cost Allocation:{' '}
                      {[viewingRecord.costCategoryName, viewingRecord.costCentreName]
                        .filter(Boolean)
                        .join(' → ')}
                    </div>
                  )}
                </div>
              </div>

              {/* Linked Participants Form Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  Meeting Participants Roster
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-white border-b border-slate-200 text-slate-500">
                        <th className="px-3 py-2 font-semibold w-10">#</th>
                        <th className="px-3 py-2 font-semibold">Family Unique ID</th>
                        <th className="px-3 py-2 font-semibold">Beneficiary Unique ID</th>
                        <th className="px-3 py-2 font-semibold">Beneficiary Name</th>
                        <th className="px-3 py-2 font-semibold">Father / Husband Name</th>
                        <th className="px-3 py-2 font-semibold">Gender</th>
                        <th className="px-3 py-2 font-semibold">Category</th>
                        <th className="px-3 py-2 font-semibold">Hamlet / Tola</th>
                        <th className="px-3 py-2 font-semibold">Aadhaar No.</th>
                        <th className="px-3 py-2 font-semibold">Mobile</th>
                        <th className="px-3 py-2 font-semibold">Village</th>
                        <th className="px-3 py-2 font-semibold">Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {getMeetingParticipants(viewingRecord).map((p, idx) => {
                        const master = beneficiaryLookup.get(
                          p.uniqueId.trim().toLowerCase()
                        );
                        return (
                        <tr key={`${p.uniqueId}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 font-mono font-bold text-indigo-800 whitespace-nowrap">
                            {p.familyUniqueId || getBeneficiaryFamilyId(master) || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono font-bold text-indigo-800 whitespace-nowrap">
                            #{p.uniqueId || '—'}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                            {p.nameOfParticipant}
                          </td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                            {p.fatherHusbandName || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{p.gender}</td>
                          <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                            {p.category || master?.category || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                            {p.hamletTola || master?.hamletTola || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                            {p.aadhaarNo || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                            {p.mobileNo || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                            {p.village || viewingRecord.village || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                            {p.beneficiaryType || viewingRecord.beneficiaryType}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold transition"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingRecord;
                  setViewingRecord(null);
                  handleEdit(target);
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Open in Form &amp; Edit</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Delete Confirmation Modal with Arithmetic CAPTCHA */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleConfirmDelete();
            }}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Confirm Meeting Record Deletion
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to permanently delete Meeting{' '}
                  <strong className="font-mono text-indigo-800">
                    #{getDisplayMeetingId(deleteTarget)}
                  </strong>{' '}
                  (<strong className="text-slate-900">{deleteTarget.activityName || 'Meeting'}</strong>
                  {deleteTarget.village ? ` · ${deleteTarget.village}` : ''}
                  {deleteTarget.dateOfTrainingMeeting
                    ? ` · ${deleteTarget.dateOfTrainingMeeting}`
                    : ''}
                  )? This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Arithmetic CAPTCHA Box */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="form2-delete-math-captcha-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Solve Arithmetic CAPTCHA to unlock Delete
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteCaptcha(generateDeleteMathCaptcha());
                    setDeleteCaptchaInput('');
                    setDeleteCaptchaError(null);
                  }}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1 transition"
                  title="Generate a new math question"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>New Question</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-sm font-bold text-slate-900 tracking-wider select-none whitespace-nowrap">
                  {deleteCaptcha.expression} = ?
                </div>
                <input
                  id="form2-delete-math-captcha-input"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  autoComplete="off"
                  value={deleteCaptchaInput}
                  onChange={(e) => {
                    setDeleteCaptchaInput(e.target.value);
                    if (deleteCaptchaError) setDeleteCaptchaError(null);
                  }}
                  placeholder="Enter answer"
                  className={`flex-1 px-3 py-2 border rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 ${
                    deleteCaptchaInput.trim() === ''
                      ? 'border-slate-300 focus:ring-indigo-500'
                      : isDeleteCaptchaSolved
                        ? 'border-emerald-400 text-emerald-800 focus:ring-emerald-500'
                        : 'border-rose-300 text-rose-800 focus:ring-rose-500'
                  }`}
                />
              </div>

              {deleteCaptchaInput.trim() !== '' && isDeleteCaptchaSolved && (
                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>CAPTCHA verified — you can proceed with deletion.</span>
                </p>
              )}
              {deleteCaptchaError && (
                <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{deleteCaptchaError}</span>
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!isDeleteCaptchaSolved}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Delete</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
