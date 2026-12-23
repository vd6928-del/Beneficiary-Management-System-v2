/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Beneficiary, RelationWithHead, VillageType } from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { canEditRecordForProfile } from '../lib/roles';
import {
  buildCombinationUniqueIdPrefix,
  computeAgeFromDobText,
  computeDobFromAgeText,
  computeNextFamilyUniqueId,
  computeNextMemberUniqueId,
  DEFAULT_OTHER_RELATION_VALUE,
  EDUCATION_OPTIONS,
  getMissingGeoFieldsForUniqueId,
  isSelfHeadRelation,
  normalizeLegacyRelationOption,
  OCCUPATION_OPTIONS,
  RELATION_WITH_HEAD_OPTIONS,
  resolveBeneficiaryFamilyUniqueId,
  SELF_HEAD_RELATION_VALUE,
  validateBeneficiaryCombinationUniqueId,
  validateFamilyUniqueId,
} from '../lib/beneficiaryId';
import {
  BENEFICIARY_CATEGORY_OPTIONS,
  normalizeLinkedCategory,
} from '../lib/landRecordsRules';
import {
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  useGeoSelectionResolver,
  type ProjectGeoSelection,
} from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import BeneficiaryDocumentsPanel from './BeneficiaryDocumentsPanel';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  UserPlus,
  Search,
  Users,
  Trash2,
  Edit2,
  Download,
  Check,
  AlertCircle,
  Filter,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Plus,
  X,
  RefreshCw,
  Crown,
  Home,
  Lock,
  Eye,
  Table as TableIcon,
} from 'lucide-react';

interface BeneficiaryMasterProps {
  beneficiaries: Beneficiary[];
  allBeneficiaries?: Beneficiary[];
  onAdd: (b: Beneficiary) => boolean | void | Promise<boolean | void>;
  onAddFamilyBatch?: (members: Beneficiary[]) => boolean | void | Promise<boolean | void>;
  onUpdate: (b: Beneficiary) => boolean | void | Promise<boolean | void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Beneficiary | null;
  onClearExternalEdit?: () => void;
}

interface AdditionalFamilyMemberDraft {
  localKey: string;
  name: string;
  fatherHusbandName: string;
  relationWithHead: RelationWithHead | string;
  isHeadOfFamily: boolean;
  isPrimaryBeneficiary: boolean;
  gender: 'Male' | 'Female' | 'Other' | '';
  dob: string;
  age: string;
  mobileNo: string;
  aadhaarNo: string;
  education: string;
  occupation: string;
}

const BENEFICIARY_CATEGORIES = BENEFICIARY_CATEGORY_OPTIONS;

const MAX_PAGE_SIZE = 200;
const PAGE_SIZE_OPTIONS = [25, 50, 100, 150, 200] as const;

type SortKey =
  | 'default'
  | 'familyUniqueId'
  | 'uniqueId'
  | 'name'
  | 'totalMembers'
  | 'fatherHusbandName'
  | 'gender'
  | 'category'
  | 'stateName'
  | 'districtName'
  | 'blockName'
  | 'cluster'
  | 'gramPanchayat'
  | 'village'
  | 'createdAt';

type SortDir = 'asc' | 'desc';

function normText(v?: string | null): string {
  return String(v || '').trim();
}

function sameText(a?: string | null, b?: string | null): boolean {
  return normText(a).toLowerCase() === normText(b).toLowerCase();
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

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

export default function BeneficiaryMaster({
  beneficiaries,
  allBeneficiaries,
  onAdd,
  onAddFamilyBatch,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: BeneficiaryMasterProps) {
  const { profile, permissions } = useAuth();
  const {
    organizations,
    userAssignedOrganizationIds,
    allVillages,
    scopedProjects,
    scopedProjectLocations,
    locationDirectory,
  } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  // Form State
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [originalEditUniqueId, setOriginalEditUniqueId] = useState<string | null>(null);
  const [viewRecord, setViewRecord] = useState<Beneficiary | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Beneficiary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{ expression: string; answer: number }>(() =>
    generateDeleteMathCaptcha()
  );
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState<string | null>(null);
  const formCardRef = useRef<HTMLDivElement | null>(null);
  const directorySectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (deleteTarget) {
      setDeleteCaptcha(generateDeleteMathCaptcha());
      setDeleteCaptchaInput('');
      setDeleteCaptchaError(null);
    }
  }, [deleteTarget]);

  const isDeleteCaptchaSolved =
    deleteCaptchaInput.trim() !== '' &&
    /^-?\d+$/.test(deleteCaptchaInput.trim()) &&
    Number(deleteCaptchaInput.trim()) === deleteCaptcha.answer;

  const reportFormError = useCallback((message: string) => {
    setFormError(message);
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  const [geo, setGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [familyUniqueId, setFamilyUniqueId] = useState('');
  const [uniqueId, setUniqueId] = useState('');
  const [name, setName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [relationWithHead, setRelationWithHead] = useState<RelationWithHead | string>(
    SELF_HEAD_RELATION_VALUE
  );
  const [isHeadOfFamily, setIsHeadOfFamily] = useState<boolean>(true);
  const [isPrimaryBeneficiary, setIsPrimaryBeneficiary] = useState<boolean>(true);
  const [dob, setDob] = useState('');
  const [age, setAge] = useState('');
  const [education, setEducation] = useState('');
  const [occupation, setOccupation] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [samagraId, setSamagraId] = useState('');
  const [village, setVillage] = useState<VillageType>('');
  const [cluster, setCluster] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [hamletTola, setHamletTola] = useState('');
  const [headOfHH, setHeadOfHH] = useState<'Yes' | 'No' | ''>('Yes');
  const [category, setCategory] = useState('');
  const [additionalMembers, setAdditionalMembers] = useState<AdditionalFamilyMemberDraft[]>([]);

  // Single-Household Family View & Inline "+ Add Member Row" State
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string>('');
  const [familyInlineRows, setFamilyInlineRows] = useState<AdditionalFamilyMemberDraft[]>([]);
  const [familyInlineError, setFamilyInlineError] = useState<string | null>(null);
  const [familyInlineSubmitting, setFamilyInlineSubmitting] = useState(false);

  // Directory View Tab ('combined' | 'family'), Search, Dropdown Selection Filters, Sorting & Pagination State
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'combined' | 'family'>('combined');
  const [showDropdownFilters, setShowDropdownFilters] = useState(true);
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState<string>('All');
  const [familyFilter, setFamilyFilter] = useState<string>('All');
  const [organizationFilter, setOrganizationFilter] = useState<string>('All');
  const [projectFilter, setProjectFilter] = useState<string>('All');
  const [stateFilter, setStateFilter] = useState<string>('All');
  const [districtFilter, setDistrictFilter] = useState<string>('All');
  const [tehsilFilter, setTehsilFilter] = useState<string>('All');
  const [blockFilter, setBlockFilter] = useState<string>('All');
  const [clusterFilter, setClusterFilter] = useState<string>('All');
  const [gramPanchayatFilter, setGramPanchayatFilter] = useState<string>('All');
  const [villageFilter, setVillageFilter] = useState<string>('All');
  const [genderFilter, setGenderFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [headOfHHFilter, setHeadOfHHFilter] = useState<string>('All');

  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [pageSize, setPageSize] = useState<number>(MAX_PAGE_SIZE);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const beneficiaryPool = useMemo(
    () => (allBeneficiaries && allBeneficiaries.length > 0 ? allBeneficiaries : beneficiaries),
    [allBeneficiaries, beneficiaries]
  );

  // Group beneficiaries by Family Unique ID for counts & drawer
  const familyMembersByFamilyId = useMemo(() => {
    const map = new Map<string, Beneficiary[]>();
    for (const b of beneficiaries) {
      const famId = resolveBeneficiaryFamilyUniqueId(b);
      if (!famId) continue;
      const list = map.get(famId) || [];
      list.push(b);
      map.set(famId, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => {
        const aHead = Boolean(
          a.isHeadOfFamily || a.headOfHH === 'Yes' || isSelfHeadRelation(a.relationWithHead)
        );
        const bHead = Boolean(
          b.isHeadOfFamily || b.headOfHH === 'Yes' || isSelfHeadRelation(b.relationWithHead)
        );
        if (aHead !== bHead) return aHead ? -1 : 1;
        return String(a.uniqueId || '').localeCompare(String(b.uniqueId || ''), 'en', {
          numeric: true,
        });
      });
    }
    return map;
  }, [beneficiaries]);

  const geoForUniqueId = useMemo(
    () => ({
      stateName: geo.stateName,
      districtName: geo.districtName,
      blockName: geo.blockName,
      villageName: (village || geo.villageName || '').trim(),
    }),
    [geo.stateName, geo.districtName, geo.blockName, geo.villageName, village]
  );

  const missingGeoForUniqueId = useMemo(
    () => getMissingGeoFieldsForUniqueId(geoForUniqueId),
    [geoForUniqueId]
  );

  const expectedUniqueIdPrefix = useMemo(
    () => buildCombinationUniqueIdPrefix(geoForUniqueId),
    [geoForUniqueId]
  );

  const nextFamilyUniqueId = useMemo(
    () => computeNextFamilyUniqueId(beneficiaryPool, geoForUniqueId, isEditing && editId ? [editId] : null),
    [beneficiaryPool, geoForUniqueId, isEditing, editId]
  );

  const nextCombinationUniqueId = useMemo(() => {
    if (!nextFamilyUniqueId) return '';
    return computeNextMemberUniqueId(beneficiaryPool, nextFamilyUniqueId, isEditing ? editId : null);
  }, [beneficiaryPool, nextFamilyUniqueId, isEditing, editId]);

  const additionalMemberUniqueIds = useMemo(() => {
    if (!nextFamilyUniqueId) return additionalMembers.map(() => '');
    const reserved: string[] = nextCombinationUniqueId ? [nextCombinationUniqueId] : [];
    return additionalMembers.map(() => {
      const nextId = computeNextMemberUniqueId(beneficiaryPool, nextFamilyUniqueId, null, reserved);
      if (nextId) reserved.push(nextId);
      return nextId;
    });
  }, [additionalMembers, beneficiaryPool, nextFamilyUniqueId, nextCombinationUniqueId]);

  const duplicateUniqueIdMatch = useMemo(() => {
    const clean = (isEditing ? uniqueId : nextCombinationUniqueId).trim().toUpperCase();
    if (!clean) return null;
    return (
      beneficiaryPool.find(
        (b) =>
          (!isEditing || b.id !== editId) &&
          String(b.uniqueId || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [isEditing, uniqueId, nextCombinationUniqueId, beneficiaryPool, editId]);

  const uniqueIdValidationError = useMemo(() => {
    const activeUniqueId = (isEditing ? uniqueId : nextCombinationUniqueId).trim();
    if (isEditing && originalEditUniqueId && activeUniqueId === originalEditUniqueId.trim()) {
      return null;
    }
    return validateBeneficiaryCombinationUniqueId(
      activeUniqueId,
      geoForUniqueId,
      isEditing ? familyUniqueId : nextFamilyUniqueId
    );
  }, [
    isEditing,
    uniqueId,
    nextCombinationUniqueId,
    originalEditUniqueId,
    geoForUniqueId,
    familyUniqueId,
    nextFamilyUniqueId,
  ]);

  const duplicateAadhaarMatch = useMemo(() => {
    const clean = aadhaarNo.trim();
    if (!/^\d{12}$/.test(clean)) return null;
    return (
      beneficiaryPool.find(
        (b) =>
          (!isEditing || b.id !== editId) &&
          String(b.aadhaarNo || '').trim() === clean
      ) || null
    );
  }, [aadhaarNo, beneficiaryPool, isEditing, editId]);

  // Keep combination Family Unique ID & Head Member Unique ID synchronized when creating new
  useEffect(() => {
    if (!isEditing) {
      setFamilyUniqueId(nextFamilyUniqueId);
      setUniqueId(nextCombinationUniqueId);
    }
  }, [isEditing, nextFamilyUniqueId, nextCombinationUniqueId]);

  // Sync geo cluster/gramPanchayat/village selections into fields
  const handleGeoChange = useCallback((next: ProjectGeoSelection) => {
    setGeo(next);
    setCluster(next.clusterName || '');
    setGramPanchayat(next.gramPanchayat || '');
    setVillage(next.villageName || '');
  }, []);

  const resetForm = () => {
    setIsEditing(false);
    setEditId(null);
    setOriginalEditUniqueId(null);
    setFormError(null);
    setGeo(EMPTY_PROJECT_GEO);
    setFamilyUniqueId('');
    setUniqueId('');
    setName('');
    setFatherHusbandName('');
    setGender('');
    setRelationWithHead(SELF_HEAD_RELATION_VALUE);
    setIsHeadOfFamily(true);
    setIsPrimaryBeneficiary(true);
    setDob('');
    setAge('');
    setEducation('');
    setOccupation('');
    setPinCode('');
    setSamagraId('');
    setVillage('');
    setCluster('');
    setGramPanchayat('');
    setAadhaarNo('');
    setMobileNo('');
    setHamletTola('');
    setHeadOfHH('Yes');
    setCategory('');
    setAdditionalMembers([]);
  };

  const handleConfirmDelete = async () => {
    if (!permissions?.canDeleteRecords || !deleteTarget || deletingId) return;
    if (!canEditRecordForProfile(profile, deleteTarget)) return;
    if (!isDeleteCaptchaSolved) {
      setDeleteCaptchaError(
        'Incorrect Math CAPTCHA answer. Please solve the equation correctly to confirm deletion.'
      );
      return;
    }
    const targetId = deleteTarget.id;
    setDeletingId(targetId);
    setDeleteCaptchaError(null);
    try {
      await Promise.resolve(onDelete(targetId));
      if (isEditing && editId === targetId) {
        resetForm();
      }
      if (viewRecord?.id === targetId) {
        setViewRecord(null);
      }
      setDeleteTarget(null);
    } finally {
      setDeletingId(null);
    }
  };

  const resetFarmerFieldsKeepLocation = () => {
    setIsEditing(false);
    setEditId(null);
    setOriginalEditUniqueId(null);
    setFormError(null);
    setFamilyUniqueId('');
    setUniqueId('');
    setName('');
    setFatherHusbandName('');
    setGender('');
    setRelationWithHead(SELF_HEAD_RELATION_VALUE);
    setIsHeadOfFamily(true);
    setIsPrimaryBeneficiary(true);
    setDob('');
    setAge('');
    setEducation('');
    setOccupation('');
    setSamagraId('');
    setAadhaarNo('');
    setMobileNo('');
    setHamletTola('');
    setHeadOfHH('Yes');
    setCategory('');
    setAdditionalMembers([]);
  };

  const createBlankMemberDraft = useCallback(
    (
      defaultFatherHusband = '',
      defaultRelation: RelationWithHead = 'Wife (Patni)'
    ): AdditionalFamilyMemberDraft => ({
      localKey: generateId(),
      name: '',
      fatherHusbandName: defaultFatherHusband,
      relationWithHead: defaultRelation,
      isHeadOfFamily: false,
      isPrimaryBeneficiary: false,
      gender: '',
      dob: '',
      age: '',
      mobileNo: '',
      aadhaarNo: '',
      education: '',
      occupation: '',
    }),
    []
  );

  const handleAddAdditionalMemberRow = () => {
    const defaultRel: RelationWithHead =
      additionalMembers.length === 0 ? 'Wife (Patni)' : 'Son (Putra / Beta)';
    setAdditionalMembers((prev) => [
      ...prev,
      createBlankMemberDraft(fatherHusbandName || name || '', defaultRel),
    ]);
  };

  const handleUpdateAdditionalMemberRow = (
    localKey: string,
    patch: Partial<AdditionalFamilyMemberDraft>
  ) => {
    setAdditionalMembers((prev) =>
      prev.map((m) => (m.localKey === localKey ? { ...m, ...patch } : m))
    );
  };

  const handleRemoveAdditionalMemberRow = (localKey: string) => {
    setAdditionalMembers((prev) => prev.filter((m) => m.localKey !== localKey));
  };

  const openHouseholdInFamilyView = useCallback(
    (famId: string, startAddRow = false) => {
      if (!famId) return;
      const famList = familyMembersByFamilyId.get(famId) || [];
      const headMember =
        famList.find(
          (m) =>
            m.isHeadOfFamily || m.headOfHH === 'Yes' || isSelfHeadRelation(m.relationWithHead)
        ) || famList[0];

      setSelectedHouseholdId(famId);
      setViewMode('family');
      setFamilyInlineError(null);
      if (startAddRow) {
        const defaultRel: RelationWithHead =
          famList.length <= 1 ? 'Wife (Patni)' : 'Son (Putra / Beta)';
        setFamilyInlineRows((prev) =>
          prev.length > 0
            ? prev
            : [createBlankMemberDraft(headMember?.name || headMember?.fatherHusbandName || '', defaultRel)]
        );
      } else {
        setFamilyInlineRows([]);
      }
      directorySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [familyMembersByFamilyId, createBlankMemberDraft]
  );

  const handleAddFamilyInlineRow = (famId: string) => {
    const famList = familyMembersByFamilyId.get(famId) || [];
    const headMember =
      famList.find(
        (m) =>
          m.isHeadOfFamily || m.headOfHH === 'Yes' || isSelfHeadRelation(m.relationWithHead)
      ) || famList[0];
    const defaultRel: RelationWithHead =
      famList.length + familyInlineRows.length <= 1 ? 'Wife (Patni)' : 'Son (Putra / Beta)';
    setFamilyInlineError(null);
    setFamilyInlineRows((prev) => [
      ...prev,
      createBlankMemberDraft(headMember?.name || headMember?.fatherHusbandName || '', defaultRel),
    ]);
  };

  const handleUpdateFamilyInlineRow = (
    localKey: string,
    patch: Partial<AdditionalFamilyMemberDraft>
  ) => {
    setFamilyInlineRows((prev) =>
      prev.map((m) => (m.localKey === localKey ? { ...m, ...patch } : m))
    );
  };

  const handleRemoveFamilyInlineRow = (localKey: string) => {
    setFamilyInlineRows((prev) => prev.filter((m) => m.localKey !== localKey));
    setFamilyInlineError(null);
  };

  const familyInlineMemberUniqueIds = useMemo(() => {
    if (!selectedHouseholdId || familyInlineRows.length === 0) {
      return familyInlineRows.map(() => '');
    }
    const reserved: string[] = [];
    return familyInlineRows.map(() => {
      const nextId = computeNextMemberUniqueId(
        beneficiaryPool,
        selectedHouseholdId,
        null,
        reserved
      );
      if (nextId) reserved.push(nextId);
      return nextId;
    });
  }, [beneficiaryPool, selectedHouseholdId, familyInlineRows]);

  const handleSaveFamilyInlineRows = async () => {
    if (!selectedHouseholdId || familyInlineRows.length === 0 || familyInlineSubmitting) return;
    const famMembers = familyMembersByFamilyId.get(selectedHouseholdId) || [];
    const anchor = famMembers[0];
    if (!anchor) {
      setFamilyInlineError('Unable to locate the selected household record.');
      return;
    }

    const resolvedVillage = (anchor.village || anchor.villageName || '').trim();
    if (!resolvedVillage) {
      setFamilyInlineError('Unable to resolve Village for this household.');
      return;
    }

    const existingHead = famMembers.find(
      (m) =>
        m.isHeadOfFamily || m.headOfHH === 'Yes' || isSelfHeadRelation(m.relationWithHead)
    );
    let newHeadCount = 0;
    const seenAadhaars = new Set<string>();

    for (let i = 0; i < familyInlineRows.length; i += 1) {
      const row = familyInlineRows[i];
      const label = `New Member Row #${i + 1}`;
      if (!row.name.trim()) {
        setFamilyInlineError(`${label}: Member Name is required.`);
        return;
      }
      if (!row.relationWithHead) {
        setFamilyInlineError(`${label}: Relation with Head is required.`);
        return;
      }
      if (!row.gender) {
        setFamilyInlineError(`${label}: Gender is required.`);
        return;
      }
      const cleanAadhaar = row.aadhaarNo.trim();
      if (cleanAadhaar && !/^\d{12}$/.test(cleanAadhaar)) {
        setFamilyInlineError(`${label}: Aadhaar Number must be exactly 12 digits.`);
        return;
      }
      if (cleanAadhaar) {
        if (seenAadhaars.has(cleanAadhaar)) {
          setFamilyInlineError(`${label}: Duplicate Aadhaar ${cleanAadhaar} in new member rows.`);
          return;
        }
        const dup = beneficiaryPool.find((b) => String(b.aadhaarNo || '').trim() === cleanAadhaar);
        if (dup) {
          setFamilyInlineError(
            `${label}: Aadhaar ${cleanAadhaar} is already registered to ${dup.name} (ID #${dup.uniqueId}).`
          );
          return;
        }
        seenAadhaars.add(cleanAadhaar);
      }
      const cleanMobile = row.mobileNo.trim();
      if (cleanMobile && !/^\d{10}$/.test(cleanMobile)) {
        setFamilyInlineError(`${label}: Mobile Number must be exactly 10 digits.`);
        return;
      }
      if (row.isHeadOfFamily) {
        newHeadCount += 1;
      }
    }

    if (newHeadCount > 1 || (newHeadCount > 0 && existingHead)) {
      setFamilyInlineError(
        existingHead
          ? `This household already has a Head of Family (${existingHead.name}). Uncheck "Head" on new rows.`
          : 'Only one member can be marked as Head of Family.'
      );
      return;
    }

    setFamilyInlineError(null);
    setFamilyInlineSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const reservedIds: string[] = [];
      const payloads: Beneficiary[] = familyInlineRows.map((row) => {
        const nextMemberUid = computeNextMemberUniqueId(
          beneficiaryPool,
          selectedHouseholdId,
          null,
          reservedIds
        );
        if (nextMemberUid) reservedIds.push(nextMemberUid);

        return {
          id: generateId(),
          organizationId: anchor.organizationId || undefined,
          organizationName: anchor.organizationName || undefined,
          projectId: anchor.projectId || undefined,
          projectName: anchor.projectName || undefined,
          stateName: anchor.stateName || undefined,
          districtName: anchor.districtName || undefined,
          tehsilName: anchor.tehsilName || undefined,
          blockName: anchor.blockName || undefined,
          clusterName: anchor.clusterName || anchor.cluster || undefined,
          villageName: resolvedVillage,
          village: resolvedVillage,
          cluster: anchor.cluster || anchor.clusterName || '',
          gramPanchayat: anchor.gramPanchayat || '',
          hamletTola: anchor.hamletTola || undefined,
          pinCode: anchor.pinCode || undefined,
          category: normalizeLinkedCategory(anchor.category || '') || undefined,
          familyUniqueId: selectedHouseholdId,
          uniqueId: nextMemberUid,
          memberUniqueId: nextMemberUid,
          relationWithHead: row.relationWithHead || DEFAULT_OTHER_RELATION_VALUE,
          isHeadOfFamily: row.isHeadOfFamily,
          headOfHH: row.isHeadOfFamily ? 'Yes' : 'No',
          isPrimaryBeneficiary: row.isPrimaryBeneficiary,
          name: row.name.trim(),
          fatherHusbandName: row.fatherHusbandName.trim(),
          gender: row.gender as 'Male' | 'Female' | 'Other',
          dob: row.dob.trim() || undefined,
          age: row.age.trim() || undefined,
          education: row.education.trim() || undefined,
          occupation: row.occupation.trim() || undefined,
          aadhaarNo: row.aadhaarNo.trim() || undefined,
          mobileNo: row.mobileNo.trim() || undefined,
          createdAt: nowIso,
        };
      });

      if (payloads.length > 1 && onAddFamilyBatch) {
        const res = await onAddFamilyBatch(payloads);
        if (res === false) {
          setFamilyInlineError('Unable to save members. Please check validation or permissions.');
          return;
        }
      } else {
        for (const payload of payloads) {
          const res = await onAdd(payload);
          if (res === false) {
            setFamilyInlineError(`Failed saving member ${payload.name}.`);
            return;
          }
        }
      }
      setFamilyInlineRows([]);
      setFamilyInlineError(null);
    } catch (err: unknown) {
      setFamilyInlineError(err instanceof Error ? err.message : 'Unable to save family member.');
    } finally {
      setFamilyInlineSubmitting(false);
    }
  };

  const handleEdit = (b: Beneficiary) => {
    if (!canEditRecordForProfile(profile, b)) {
      setFormError(
        'View-only record: Field Workers can view all project villages, but can only edit records in their own assigned village(s).'
      );
      return;
    }
    const recordVillage = (b.village || b.villageName || '').trim();
    setIsEditing(true);
    setEditId(b.id);
    setOriginalEditUniqueId(b.uniqueId);
    setFormError(null);
    const initialGeo: ProjectGeoSelection = {
      organizationId: b.organizationId || '',
      organizationName: b.organizationName || '',
      projectId: b.projectId || '',
      projectName: b.projectName || '',
      stateName: b.stateName || '',
      districtName: b.districtName || '',
      tehsilName: b.tehsilName || '',
      blockName: b.blockName || '',
      clusterName: b.clusterName || b.cluster || '',
      gramPanchayat: b.gramPanchayat || '',
      villageName: recordVillage,
    };

    const resolvedGeo: ProjectGeoSelection = resolveGeoSelection(initialGeo);

    setGeo({
      ...resolvedGeo,
      villageName: resolvedGeo.villageName || recordVillage,
    });
    const resolvedFam = resolveBeneficiaryFamilyUniqueId(b);
    const isHead = Boolean(
      b.isHeadOfFamily || b.headOfHH === 'Yes' || isSelfHeadRelation(b.relationWithHead)
    );
    setFamilyUniqueId(resolvedFam);
    setUniqueId(b.uniqueId);
    setName(b.name);
    setFatherHusbandName(b.fatherHusbandName);
    setGender(b.gender);
    setRelationWithHead(normalizeLegacyRelationOption(b.relationWithHead, isHead));
    setIsHeadOfFamily(isHead);
    setIsPrimaryBeneficiary(b.isPrimaryBeneficiary !== false);
    setDob(b.dob || '');
    setAge(b.age || '');
    setEducation(b.education || '');
    setOccupation(b.occupation || '');
    setPinCode(b.pinCode || '');
    setSamagraId(b.samagraId || '');
    setVillage(resolvedGeo.villageName || recordVillage);
    setCluster(resolvedGeo.clusterName || b.cluster);
    setGramPanchayat(resolvedGeo.gramPanchayat || b.gramPanchayat);
    setAadhaarNo(b.aadhaarNo || '');
    setMobileNo(b.mobileNo || '');
    setHamletTola(b.hamletTola || '');
    setHeadOfHH(isHead ? 'Yes' : b.headOfHH || 'No');
    setCategory(normalizeLinkedCategory(b.category || ''));
    setAdditionalMembers([]);
    onShowEntryForm?.();

    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      handleEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const resolvedFamilyId = (
      isEditing ? familyUniqueId.trim() : nextFamilyUniqueId.trim()
    ).toUpperCase();
    const resolvedUniqueId = (
      isEditing ? uniqueId.trim() : nextCombinationUniqueId.trim()
    ).toUpperCase();
    const resolvedCluster = (cluster || geo.clusterName || '').trim();
    const resolvedGp = (gramPanchayat || geo.gramPanchayat || '').trim();
    const resolvedVillage = (village || geo.villageName || '').trim();

    const missingProjectGeoFields: string[] = [];
    if (!geo.organizationId?.trim()) missingProjectGeoFields.push('Organization');
    if (!geo.projectId?.trim()) missingProjectGeoFields.push('Project Name');
    if (!geo.stateName?.trim()) missingProjectGeoFields.push('State');
    if (!geo.districtName?.trim()) missingProjectGeoFields.push('District');
    if (!geo.tehsilName?.trim()) missingProjectGeoFields.push('Tehsil');
    if (!geo.blockName?.trim()) missingProjectGeoFields.push('Block');
    if (!resolvedCluster) missingProjectGeoFields.push('Cluster');
    if (!resolvedGp) missingProjectGeoFields.push('Gram Panchayat');
    if (!resolvedVillage) missingProjectGeoFields.push('Village');

    if (missingProjectGeoFields.length > 0) {
      reportFormError(
        `Please select all required Project & Geography Selection fields: ${missingProjectGeoFields.join(', ')}.`
      );
      return;
    }

    if (
      !isEditing ||
      (originalEditUniqueId && resolvedUniqueId !== originalEditUniqueId.trim().toUpperCase())
    ) {
      if (resolvedFamilyId && !isEditing) {
        const famErr = validateFamilyUniqueId(resolvedFamilyId, geoForUniqueId);
        if (famErr) {
          reportFormError(famErr);
          return;
        }
      }
      const comboError = validateBeneficiaryCombinationUniqueId(
        resolvedUniqueId,
        geoForUniqueId,
        isEditing ? undefined : resolvedFamilyId
      );
      if (comboError) {
        reportFormError(comboError);
        return;
      }
    }

    if (!name.trim() || !resolvedUniqueId || !resolvedVillage) {
      reportFormError(
        'Please fill in Beneficiary Name with Surname, State/District/Block/Village, and Unique ID.'
      );
      return;
    }

    if (!gender) {
      reportFormError('Please select Gender.');
      return;
    }

    const cleanAadhaar = aadhaarNo.trim();
    if (cleanAadhaar && !/^\d{12}$/.test(cleanAadhaar)) {
      reportFormError('Aadhaar Number must be exactly 12 digits.');
      return;
    }

    if (duplicateAadhaarMatch) {
      reportFormError(
        `Duplicate Beneficiary: Aadhaar Number ${cleanAadhaar} is already registered to ${duplicateAadhaarMatch.name} (ID #${duplicateAadhaarMatch.uniqueId}${duplicateAadhaarMatch.village ? `, Village: ${duplicateAadhaarMatch.village}` : ''}).`
      );
      return;
    }

    const cleanMobile = mobileNo.trim();
    if (cleanMobile && !/^\d{10}$/.test(cleanMobile)) {
      reportFormError('Mobile Number must be exactly 10 digits.');
      return;
    }

    const cleanPin = pinCode.trim();
    if (cleanPin && !/^\d{6}$/.test(cleanPin)) {
      reportFormError('PIN Code must be exactly 6 digits.');
      return;
    }

    if (duplicateUniqueIdMatch) {
      reportFormError(
        `A beneficiary with Unique ID ${resolvedUniqueId} already exists (${duplicateUniqueIdMatch.name}).`
      );
      return;
    }

    // Validate repeatable Additional Family Members when registering a family
    const seenBatchAadhaars = new Set<string>(cleanAadhaar ? [cleanAadhaar] : []);
    let batchHeadCount = isHeadOfFamily ? 1 : 0;

    if (!isEditing && additionalMembers.length > 0) {
      for (let i = 0; i < additionalMembers.length; i += 1) {
        const m = additionalMembers[i];
        const label = `Family Member #${i + 2}`;
        if (!m.name.trim()) {
          reportFormError(`${label}: Member Name is required.`);
          return;
        }
        if (!m.relationWithHead) {
          reportFormError(`${label}: Please select Relation with Head.`);
          return;
        }
        if (!m.gender) {
          reportFormError(`${label}: Please select Gender.`);
          return;
        }
        const mAadhaar = m.aadhaarNo.trim();
        if (mAadhaar && !/^\d{12}$/.test(mAadhaar)) {
          reportFormError(`${label}: Aadhaar Number must be exactly 12 digits.`);
          return;
        }
        if (mAadhaar) {
          if (seenBatchAadhaars.has(mAadhaar)) {
            reportFormError(
              `${label}: Duplicate Aadhaar Number ${mAadhaar} within this family form.`
            );
            return;
          }
          const dbDup = beneficiaryPool.find((b) => String(b.aadhaarNo || '').trim() === mAadhaar);
          if (dbDup) {
            reportFormError(
              `${label}: Aadhaar Number ${mAadhaar} is already registered to ${dbDup.name} (ID #${dbDup.uniqueId}).`
            );
            return;
          }
          seenBatchAadhaars.add(mAadhaar);
        }
        const mMobile = m.mobileNo.trim();
        if (mMobile && !/^\d{10}$/.test(mMobile)) {
          reportFormError(`${label}: Mobile Number must be exactly 10 digits.`);
          return;
        }
        if (m.isHeadOfFamily) {
          batchHeadCount += 1;
        }
      }
      if (batchHeadCount > 1) {
        reportFormError('Only one member in the family can be marked as Head of Family.');
        return;
      }
    }

    setFormError(null);
    const sharedGeoAndCategory = {
      organizationId: geo.organizationId || undefined,
      organizationName: geo.organizationName || undefined,
      projectId: geo.projectId || undefined,
      projectName: geo.projectName || undefined,
      stateName: geo.stateName || undefined,
      districtName: geo.districtName || undefined,
      tehsilName: geo.tehsilName || undefined,
      blockName: geo.blockName || undefined,
      clusterName: (cluster || geo.clusterName || '').trim() || undefined,
      villageName: resolvedVillage,
      village: resolvedVillage,
      cluster: (cluster || geo.clusterName || '').trim(),
      gramPanchayat: (gramPanchayat || geo.gramPanchayat || '').trim(),
      hamletTola: hamletTola.trim() || undefined,
      pinCode: cleanPin || undefined,
      category: normalizeLinkedCategory(category) || undefined,
      familyUniqueId: resolvedFamilyId || undefined,
    };

    const primaryData: Beneficiary = {
      id: isEditing && editId ? editId : generateId(),
      ...sharedGeoAndCategory,
      uniqueId: resolvedUniqueId,
      memberUniqueId: resolvedUniqueId,
      relationWithHead:
        relationWithHead || (isHeadOfFamily ? SELF_HEAD_RELATION_VALUE : undefined),
      isHeadOfFamily,
      headOfHH: isHeadOfFamily ? 'Yes' : headOfHH || 'No',
      isPrimaryBeneficiary,
      name: name.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      dob: dob.trim() || undefined,
      age: age.trim() || undefined,
      education: education.trim() || undefined,
      occupation: occupation.trim() || undefined,
      samagraId: samagraId.trim() || undefined,
      aadhaarNo: cleanAadhaar || undefined,
      mobileNo: cleanMobile || undefined,
      createdAt:
        isEditing && editId
          ? beneficiaries.find((b) => b.id === editId)?.createdAt ||
            new Date().toISOString()
          : new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      if (isEditing) {
        const result = await onUpdate(primaryData);
        if (result !== false) {
          resetForm();
        } else {
          reportFormError(
            'Beneficiary entry could not be updated. Please check the alert banner above.'
          );
        }
      } else if (additionalMembers.length > 0) {
        const nowIso = new Date().toISOString();
        const extraRecords: Beneficiary[] = additionalMembers.map((m, idx) => {
          const memberUid =
            additionalMemberUniqueIds[idx] ||
            computeNextMemberUniqueId(beneficiaryPool, resolvedFamilyId, null, [resolvedUniqueId]);
          return {
            id: generateId(),
            ...sharedGeoAndCategory,
            uniqueId: memberUid,
            memberUniqueId: memberUid,
            relationWithHead: m.relationWithHead || DEFAULT_OTHER_RELATION_VALUE,
            isHeadOfFamily: m.isHeadOfFamily,
            headOfHH: m.isHeadOfFamily ? 'Yes' : 'No',
            isPrimaryBeneficiary: m.isPrimaryBeneficiary,
            name: m.name.trim(),
            fatherHusbandName: m.fatherHusbandName.trim(),
            gender: m.gender as 'Male' | 'Female' | 'Other',
            dob: m.dob.trim() || undefined,
            age: m.age.trim() || undefined,
            education: m.education.trim() || undefined,
            occupation: m.occupation.trim() || undefined,
            aadhaarNo: m.aadhaarNo.trim() || undefined,
            mobileNo: m.mobileNo.trim() || undefined,
            createdAt: nowIso,
          };
        });
        const allMembers = [primaryData, ...extraRecords];
        if (onAddFamilyBatch) {
          const result = await onAddFamilyBatch(allMembers);
          if (result !== false) {
            resetFarmerFieldsKeepLocation();
          }
        } else {
          for (const member of allMembers) {
            const r = await onAdd(member);
            if (r === false) {
              reportFormError(`Failed saving member ${member.name}.`);
              return;
            }
          }
          resetFarmerFieldsKeepLocation();
        }
      } else {
        const result = await onAdd(primaryData);
        if (result !== false) {
          resetFarmerFieldsKeepLocation();
        } else {
          reportFormError(
            'Beneficiary entry could not be saved. Please check the alert banner above for permission or validation details.'
          );
        }
      }
    } catch (err: unknown) {
      reportFormError(
        err instanceof Error ? err.message : 'Unable to save beneficiary entry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Dynamic Dropdown Options (Cascaded from beneficiaries + scoped projects/locations + location directory)
  const dropdownOptions = useMemo(() => {
    const uniqSorted = (
      vals: Array<string | undefined | null>,
      includeCurrent?: string
    ) => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const raw of vals) {
        const clean = normText(raw);
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
      }
      if (includeCurrent && includeCurrent !== 'All') {
        const cleanCur = normText(includeCurrent);
        if (cleanCur && !seen.has(cleanCur.toLowerCase())) {
          out.push(cleanCur);
        }
      }
      return out.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    };

    const scopedOrgs =
      userAssignedOrganizationIds && userAssignedOrganizationIds.length > 0
        ? organizations.filter((o) => userAssignedOrganizationIds.includes(o.id))
        : organizations;

    const organizationOpts = uniqSorted(
      [
        ...scopedOrgs.map((o) => o.name),
        ...scopedProjects.map((p) => p.organizationName),
        ...beneficiaries.map((b) => b.organizationName),
      ],
      organizationFilter
    );

    const matchedOrgIds = new Set(
      scopedOrgs
        .filter((o) => organizationFilter === 'All' || sameText(o.name, organizationFilter))
        .map((o) => o.id)
    );

    const orgProjects =
      organizationFilter === 'All'
        ? scopedProjects
        : scopedProjects.filter(
            (p) =>
              (p.organizationId && matchedOrgIds.has(p.organizationId)) ||
              sameText(p.organizationName, organizationFilter)
          );

    const byOrganization =
      organizationFilter === 'All'
        ? beneficiaries
        : beneficiaries.filter(
            (b) =>
              sameText(b.organizationName, organizationFilter) ||
              (b.organizationId && matchedOrgIds.has(b.organizationId))
          );

    const projectOpts = uniqSorted(
      [
        ...orgProjects.map((p) => p.name),
        ...byOrganization.map((b) => b.projectName),
      ],
      projectFilter
    );

    const matchedProjectIds = new Set(
      orgProjects
        .filter((p) => projectFilter === 'All' || sameText(p.name, projectFilter))
        .map((p) => p.id)
    );
    const projectLocsForFilter =
      organizationFilter === 'All' && projectFilter === 'All'
        ? scopedProjectLocations
        : scopedProjectLocations.filter((l) => matchedProjectIds.has(l.projectId));
    const projectRecordsForFilter =
      projectFilter === 'All'
        ? orgProjects
        : orgProjects.filter((p) => sameText(p.name, projectFilter));

    const byProject =
      projectFilter === 'All'
        ? byOrganization
        : byOrganization.filter(
            (b) =>
              sameText(b.projectName, projectFilter) ||
              (b.projectId && matchedProjectIds.has(b.projectId))
          );

    const projectStatesSet = new Set(
      [
        ...byProject.map((b) => normText(b.stateName).toLowerCase()),
        ...projectRecordsForFilter.map((p) => normText(p.stateName).toLowerCase()),
      ].filter(Boolean)
    );
    const scopedLocDir =
      organizationFilter === 'All' && projectFilter === 'All'
        ? locationDirectory
        : projectStatesSet.size > 0
          ? locationDirectory.filter((l) =>
              projectStatesSet.has(normText(l.stateName).toLowerCase())
            )
          : [];

    const stateOpts = uniqSorted(
      [
        ...byProject.map((b) => b.stateName),
        ...projectRecordsForFilter.map((p) => p.stateName),
        ...scopedLocDir.map((l) => l.stateName),
      ],
      stateFilter
    );

    const byState =
      stateFilter === 'All'
        ? byProject
        : byProject.filter((b) => sameText(b.stateName, stateFilter));

    const districtOpts = uniqSorted(
      [
        ...byState.map((b) => b.districtName),
        ...projectLocsForFilter.map((l) => l.districtName),
        ...projectRecordsForFilter
          .filter((p) => stateFilter === 'All' || sameText(p.stateName, stateFilter))
          .map((p) => p.districtName),
        ...scopedLocDir
          .filter((l) => stateFilter === 'All' || sameText(l.stateName, stateFilter))
          .map((l) => l.districtName),
      ],
      districtFilter
    );

    const byDistrict =
      districtFilter === 'All'
        ? byState
        : byState.filter((b) => sameText(b.districtName, districtFilter));

    const tehsilOpts = uniqSorted(
      [
        ...byDistrict.map((b) => b.tehsilName),
        ...projectLocsForFilter
          .filter((l) => districtFilter === 'All' || sameText(l.districtName, districtFilter))
          .map((l) => l.tehsil),
        ...scopedLocDir
          .filter(
            (l) =>
              (stateFilter === 'All' || sameText(l.stateName, stateFilter)) &&
              (districtFilter === 'All' || sameText(l.districtName, districtFilter))
          )
          .map((l) => l.tehsilName),
      ],
      tehsilFilter
    );

    const byTehsil =
      tehsilFilter === 'All'
        ? byDistrict
        : byDistrict.filter((b) => sameText(b.tehsilName, tehsilFilter));

    const blockOpts = uniqSorted(
      [
        ...byTehsil.map((b) => b.blockName),
        ...projectLocsForFilter
          .filter(
            (l) =>
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (tehsilFilter === 'All' || sameText(l.tehsil, tehsilFilter))
          )
          .map((l) => l.block),
        ...scopedLocDir
          .filter(
            (l) =>
              (stateFilter === 'All' || sameText(l.stateName, stateFilter)) &&
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (tehsilFilter === 'All' || sameText(l.tehsilName, tehsilFilter))
          )
          .map((l) => l.blockName),
      ],
      blockFilter
    );

    const byBlock =
      blockFilter === 'All'
        ? byTehsil
        : byTehsil.filter((b) => sameText(b.blockName, blockFilter));

    const clusterOpts = uniqSorted(
      [
        ...byBlock.map((b) => b.clusterName || b.cluster),
        ...projectLocsForFilter
          .filter(
            (l) =>
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (blockFilter === 'All' || sameText(l.block, blockFilter))
          )
          .map((l) => l.cluster),
        ...scopedLocDir
          .filter(
            (l) =>
              (stateFilter === 'All' || sameText(l.stateName, stateFilter)) &&
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (tehsilFilter === 'All' || sameText(l.tehsilName, tehsilFilter)) &&
              (blockFilter === 'All' || sameText(l.blockName, blockFilter))
          )
          .map((l) => l.clusterName),
      ],
      clusterFilter
    );

    const byCluster =
      clusterFilter === 'All'
        ? byBlock
        : byBlock.filter((b) => sameText(b.clusterName || b.cluster, clusterFilter));

    const gpOpts = uniqSorted(
      [
        ...byCluster.map((b) => b.gramPanchayat),
        ...projectLocsForFilter
          .filter(
            (l) =>
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (blockFilter === 'All' || sameText(l.block, blockFilter)) &&
              (clusterFilter === 'All' || sameText(l.cluster, clusterFilter))
          )
          .map((l) => l.gramPanchayat),
        ...scopedLocDir
          .filter(
            (l) =>
              (stateFilter === 'All' || sameText(l.stateName, stateFilter)) &&
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (tehsilFilter === 'All' || sameText(l.tehsilName, tehsilFilter)) &&
              (blockFilter === 'All' || sameText(l.blockName, blockFilter)) &&
              (clusterFilter === 'All' || sameText(l.clusterName, clusterFilter))
          )
          .map((l) => l.gramPanchayat),
      ],
      gramPanchayatFilter
    );

    const byGp =
      gramPanchayatFilter === 'All'
        ? byCluster
        : byCluster.filter((b) => sameText(b.gramPanchayat, gramPanchayatFilter));

    const villageOpts = uniqSorted(
      [
        ...byGp.map((b) => b.village || b.villageName),
        ...projectLocsForFilter
          .filter(
            (l) =>
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (tehsilFilter === 'All' || sameText(l.tehsil, tehsilFilter)) &&
              (blockFilter === 'All' || sameText(l.block, blockFilter)) &&
              (clusterFilter === 'All' || sameText(l.cluster, clusterFilter)) &&
              (gramPanchayatFilter === 'All' || sameText(l.gramPanchayat, gramPanchayatFilter))
          )
          .map((l) => l.village),
        ...scopedLocDir
          .filter(
            (l) =>
              (stateFilter === 'All' || sameText(l.stateName, stateFilter)) &&
              (districtFilter === 'All' || sameText(l.districtName, districtFilter)) &&
              (tehsilFilter === 'All' || sameText(l.tehsilName, tehsilFilter)) &&
              (blockFilter === 'All' || sameText(l.blockName, blockFilter)) &&
              (clusterFilter === 'All' || sameText(l.clusterName, clusterFilter)) &&
              (gramPanchayatFilter === 'All' || sameText(l.gramPanchayat, gramPanchayatFilter))
          )
          .map((l) => l.villageName),
        ...(organizationFilter === 'All' &&
        projectFilter === 'All' &&
        stateFilter === 'All' &&
        districtFilter === 'All' &&
        tehsilFilter === 'All' &&
        blockFilter === 'All' &&
        clusterFilter === 'All' &&
        gramPanchayatFilter === 'All'
          ? allVillages
          : []),
      ],
      villageFilter
    );

    const categoryOpts = [...BENEFICIARY_CATEGORIES];

    const quickBeneficiaryOpts = byGp
      .filter((b) => villageFilter === 'All' || sameText(b.village || b.villageName, villageFilter))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

    const familyFilterMap = new Map<
      string,
      { familyId: string; headName: string; villageName: string; count: number }
    >();
    for (const b of beneficiaries) {
      const famId = resolveBeneficiaryFamilyUniqueId(b);
      if (!famId) continue;
      const existing = familyFilterMap.get(famId);
      const isHead = Boolean(
        b.isHeadOfFamily || b.headOfHH === 'Yes' || isSelfHeadRelation(b.relationWithHead)
      );
      const vName = (b.village || b.villageName || '').trim();
      if (!existing) {
        familyFilterMap.set(famId, {
          familyId: famId,
          headName: b.name,
          villageName: vName,
          count: 1,
        });
      } else {
        existing.count += 1;
        if (isHead) {
          existing.headName = b.name;
          if (vName) existing.villageName = vName;
        }
      }
    }
    const familyOpts = Array.from(familyFilterMap.values()).sort((a, b) =>
      a.familyId.localeCompare(b.familyId, 'en', { numeric: true })
    );

    return {
      organizationOpts,
      projectOpts,
      stateOpts,
      districtOpts,
      tehsilOpts,
      blockOpts,
      clusterOpts,
      gpOpts,
      villageOpts,
      categoryOpts,
      quickBeneficiaryOpts,
      familyOpts,
    };
  }, [
    beneficiaries,
    organizations,
    userAssignedOrganizationIds,
    scopedProjects,
    scopedProjectLocations,
    locationDirectory,
    allVillages,
    organizationFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    tehsilFilter,
    blockFilter,
    clusterFilter,
    gramPanchayatFilter,
    villageFilter,
    categoryFilter,
  ]);

  const activeDropdownFilterCount = useMemo(() => {
    let count = 0;
    if (selectedBeneficiaryId !== 'All') count += 1;
    if (familyFilter !== 'All') count += 1;
    if (organizationFilter !== 'All') count += 1;
    if (projectFilter !== 'All') count += 1;
    if (stateFilter !== 'All') count += 1;
    if (districtFilter !== 'All') count += 1;
    if (tehsilFilter !== 'All') count += 1;
    if (blockFilter !== 'All') count += 1;
    if (clusterFilter !== 'All') count += 1;
    if (gramPanchayatFilter !== 'All') count += 1;
    if (villageFilter !== 'All') count += 1;
    if (genderFilter !== 'All') count += 1;
    if (categoryFilter !== 'All') count += 1;
    if (headOfHHFilter !== 'All') count += 1;
    return count;
  }, [
    selectedBeneficiaryId,
    familyFilter,
    organizationFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    tehsilFilter,
    blockFilter,
    clusterFilter,
    gramPanchayatFilter,
    villageFilter,
    genderFilter,
    categoryFilter,
    headOfHHFilter,
  ]);

  const hasAnyFilter = activeDropdownFilterCount > 0 || searchTerm.trim().length > 0;

  const handleClearAllFilters = () => {
    setSearchTerm('');
    setSelectedBeneficiaryId('All');
    setFamilyFilter('All');
    setOrganizationFilter('All');
    setProjectFilter('All');
    setStateFilter('All');
    setDistrictFilter('All');
    setTehsilFilter('All');
    setBlockFilter('All');
    setClusterFilter('All');
    setGramPanchayatFilter('All');
    setVillageFilter('All');
    setGenderFilter('All');
    setCategoryFilter('All');
    setHeadOfHHFilter('All');
    setCurrentPage(1);
  };

  // Filtered Beneficiaries
  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matchedOrgIds =
      organizationFilter === 'All'
        ? null
        : new Set(
            organizations
              .filter((o) => sameText(o.name, organizationFilter))
              .map((o) => o.id)
          );
    const matchedProjectIds =
      projectFilter === 'All'
        ? null
        : new Set(
            scopedProjects
              .filter((p) => sameText(p.name, projectFilter))
              .map((p) => p.id)
          );
    return beneficiaries.filter((b) => {
      const bFamilyId = resolveBeneficiaryFamilyUniqueId(b);
      if (selectedBeneficiaryId !== 'All' && b.id !== selectedBeneficiaryId) {
        return false;
      }
      if (familyFilter !== 'All' && bFamilyId !== familyFilter) {
        return false;
      }
      if (
        organizationFilter !== 'All' &&
        !sameText(b.organizationName, organizationFilter) &&
        !(b.organizationId && matchedOrgIds?.has(b.organizationId))
      ) {
        return false;
      }
      if (
        projectFilter !== 'All' &&
        !sameText(b.projectName, projectFilter) &&
        !(b.projectId && matchedProjectIds?.has(b.projectId))
      ) {
        return false;
      }
      if (stateFilter !== 'All' && !sameText(b.stateName, stateFilter)) {
        return false;
      }
      if (districtFilter !== 'All' && !sameText(b.districtName, districtFilter)) {
        return false;
      }
      if (tehsilFilter !== 'All' && !sameText(b.tehsilName, tehsilFilter)) {
        return false;
      }
      if (blockFilter !== 'All' && !sameText(b.blockName, blockFilter)) {
        return false;
      }
      if (clusterFilter !== 'All' && !sameText(b.clusterName || b.cluster, clusterFilter)) {
        return false;
      }
      if (gramPanchayatFilter !== 'All' && !sameText(b.gramPanchayat, gramPanchayatFilter)) {
        return false;
      }
      if (villageFilter !== 'All' && !sameText(b.village || b.villageName, villageFilter)) {
        return false;
      }
      if (genderFilter !== 'All' && b.gender !== genderFilter) {
        return false;
      }
      if (
        categoryFilter !== 'All' &&
        !sameText(normalizeLinkedCategory(b.category), categoryFilter)
      ) {
        return false;
      }
      if (headOfHHFilter !== 'All') {
        const isHead = Boolean(
          b.isHeadOfFamily || b.headOfHH === 'Yes' || isSelfHeadRelation(b.relationWithHead)
        );
        if (headOfHHFilter === 'Yes' && !isHead) return false;
        if (headOfHHFilter === 'No' && isHead) return false;
      }

      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.uniqueId.toLowerCase().includes(q) ||
        bFamilyId.toLowerCase().includes(q) ||
        (b.relationWithHead && b.relationWithHead.toLowerCase().includes(q)) ||
        (b.fatherHusbandName && b.fatherHusbandName.toLowerCase().includes(q)) ||
        (b.mobileNo && b.mobileNo.includes(q)) ||
        (b.aadhaarNo && b.aadhaarNo.includes(q)) ||
        (b.pinCode && b.pinCode.includes(q)) ||
        (b.occupation && b.occupation.toLowerCase().includes(q)) ||
        (b.village && b.village.toLowerCase().includes(q)) ||
        (b.villageName && b.villageName.toLowerCase().includes(q)) ||
        (b.blockName && b.blockName.toLowerCase().includes(q)) ||
        (b.districtName && b.districtName.toLowerCase().includes(q)) ||
        (b.stateName && b.stateName.toLowerCase().includes(q)) ||
        (b.cluster && b.cluster.toLowerCase().includes(q)) ||
        (b.gramPanchayat && b.gramPanchayat.toLowerCase().includes(q)) ||
        (b.projectName && b.projectName.toLowerCase().includes(q)) ||
        (b.category && b.category.toLowerCase().includes(q))
      );
    });
  }, [
    beneficiaries,
    organizations,
    scopedProjects,
    searchTerm,
    selectedBeneficiaryId,
    familyFilter,
    organizationFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    tehsilFilter,
    blockFilter,
    clusterFilter,
    gramPanchayatFilter,
    villageFilter,
    genderFilter,
    categoryFilter,
    headOfHHFilter,
  ]);

  // Keep selectedHouseholdId valid only if currently open
  useEffect(() => {
    if (!selectedHouseholdId) return;
    if (!familyMembersByFamilyId.has(selectedHouseholdId)) {
      setSelectedHouseholdId('');
      setFamilyInlineRows([]);
    }
  }, [familyMembersByFamilyId, selectedHouseholdId]);

  const uniqueFamilyCountInView = useMemo(() => {
    const s = new Set<string>();
    for (const b of filtered) {
      const fam = resolveBeneficiaryFamilyUniqueId(b);
      if (fam) s.add(fam);
    }
    return s.size;
  }, [filtered]);

  // All Families Tabular Rows (respecting active search & dropdown filters)
  const filteredFamilyRows = useMemo(() => {
    const matchedFamIds = new Set<string>();
    for (const b of filtered) {
      const fam = resolveBeneficiaryFamilyUniqueId(b);
      if (fam) matchedFamIds.add(fam);
    }

    const rows = Array.from(matchedFamIds).map((famId) => {
      const members = familyMembersByFamilyId.get(famId) || [];
      const head =
        members.find(
          (m) =>
            m.isHeadOfFamily ||
            m.headOfHH === 'Yes' ||
            isSelfHeadRelation(m.relationWithHead)
        ) || members[0];
      const primaryMobile =
        head?.mobileNo || members.find((m) => Boolean(m.mobileNo?.trim()))?.mobileNo || '';
      const primaryCategory =
        head?.category || members.find((m) => Boolean(m.category?.trim()))?.category || '';
      const primarySamagra =
        head?.samagraId || members.find((m) => Boolean(m.samagraId?.trim()))?.samagraId || '';

      return {
        familyId: famId,
        head,
        members,
        totalMembers: members.length,
        headName: head?.name?.trim() || '—',
        headMemberId: head?.uniqueId || '—',
        memberNamesSummary: members.map((m) => m.name?.trim()).filter(Boolean).join(', '),
        category: primaryCategory,
        mobileNo: primaryMobile,
        samagraId: primarySamagra,
        organizationName: head?.organizationName || '',
        projectName: head?.projectName || '',
        stateName: head?.stateName || '',
        districtName: head?.districtName || '',
        tehsilName: head?.tehsilName || '',
        blockName: head?.blockName || '',
        cluster: head?.clusterName || head?.cluster || '',
        gramPanchayat: head?.gramPanchayat || '',
        village: head?.village || head?.villageName || '',
        hamletTola: head?.hamletTola || '',
        pinCode: head?.pinCode || '',
        createdAt: head?.createdAt || '',
        canEditHousehold: Boolean(head && canEditRecordForProfile(profile, head)),
      };
    });

    if (sortKey === 'default') {
      return rows.sort((a, b) =>
        a.familyId.localeCompare(b.familyId, 'en', { numeric: true, sensitivity: 'base' })
      );
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    return rows.sort((a, b) => {
      if (sortKey === 'totalMembers') {
        return (a.totalMembers - b.totalMembers) * dir;
      }
      const getVal = (item: typeof a): string => {
        switch (sortKey) {
          case 'familyUniqueId':
            return item.familyId;
          case 'uniqueId':
            return item.headMemberId;
          case 'name':
            return item.headName;
          case 'category':
            return item.category;
          case 'stateName':
            return item.stateName;
          case 'districtName':
            return item.districtName;
          case 'blockName':
            return item.blockName;
          case 'cluster':
            return item.cluster;
          case 'gramPanchayat':
            return item.gramPanchayat;
          case 'village':
            return item.village;
          case 'createdAt':
            return item.createdAt;
          default:
            return item.familyId;
        }
      };
      return (
        getVal(a).localeCompare(getVal(b), 'en', { numeric: true, sensitivity: 'base' }) * dir
      );
    });
  }, [filtered, familyMembersByFamilyId, profile, sortKey, sortDir]);

  // Sorted Beneficiaries
  const sortedFiltered = useMemo(() => {
    if (sortKey === 'default') return filtered;
    const copy = [...filtered];
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      const getVal = (item: Beneficiary): string => {
        switch (sortKey) {
          case 'familyUniqueId':
            return resolveBeneficiaryFamilyUniqueId(item);
          case 'uniqueId':
            return normText(item.uniqueId);
          case 'name':
            return normText(item.name);
          case 'fatherHusbandName':
            return normText(item.fatherHusbandName);
          case 'gender':
            return normText(item.gender);
          case 'category':
            return normText(item.category);
          case 'stateName':
            return normText(item.stateName);
          case 'districtName':
            return normText(item.districtName);
          case 'blockName':
            return normText(item.blockName);
          case 'cluster':
            return normText(item.clusterName || item.cluster);
          case 'gramPanchayat':
            return normText(item.gramPanchayat);
          case 'village':
            return normText(item.village || item.villageName);
          case 'createdAt':
            return normText(item.createdAt);
          default:
            return '';
        }
      };
      return (
        getVal(a).localeCompare(getVal(b), 'en', { numeric: true, sensitivity: 'base' }) * dir
      );
    });
    return copy;
  }, [filtered, sortKey, sortDir]);

  const handleToggleSort = (key: SortKey) => {
    setCurrentPage(1);
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortKey('default');
      setSortDir('asc');
    }
  };

  // Pagination (Strictly capped at MAX_PAGE_SIZE = 200 entries per page)
  const effectivePageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, pageSize));
  const totalEntries =
    viewMode === 'family' ? filteredFamilyRows.length : sortedFiltered.length;
  const totalPages = Math.max(1, Math.ceil(totalEntries / effectivePageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * effectivePageSize;
  const endIndex = Math.min(startIndex + effectivePageSize, totalEntries);

  const paginatedRows = useMemo(
    () => sortedFiltered.slice(startIndex, endIndex),
    [sortedFiltered, startIndex, endIndex]
  );

  const paginatedFamilyRows = useMemo(
    () => filteredFamilyRows.slice(startIndex, endIndex),
    [filteredFamilyRows, startIndex, endIndex]
  );

  // Reset to page 1 when filters or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    viewMode,
    selectedBeneficiaryId,
    familyFilter,
    organizationFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    tehsilFilter,
    blockFilter,
    clusterFilter,
    gramPanchayatFilter,
    villageFilter,
    genderFilter,
    categoryFilter,
    headOfHHFilter,
    effectivePageSize,
  ]);

  // Clamp currentPage if entries shrink
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setCurrentPage(clamped);
    directorySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const pageNumbers = useMemo(
    () => getPageNumbers(safePage, totalPages),
    [safePage, totalPages]
  );

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-500 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-slate-900 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-slate-900 shrink-0" />
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Section: Beneficiary Register / Edit Form */}
      {!hideEntryForm && (
        <div
          ref={formCardRef}
          className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 -mx-6 -mt-6 px-6 py-4 rounded-t-2xl mb-5 bg-[#D1E5FE] border-b border-[#b2d1f7]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/90 flex items-center justify-center text-blue-700 shrink-0 shadow-xs">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {isEditing ? 'Edit Beneficiary' : 'Beneficiary Register'}
                </h2>
                <p className="text-xs text-gray-800 mt-0.5">
                  {isEditing
                    ? 'Modify the details of registered farmer.'
                    : 'Auto-assigns Unique ID from State, District, Block, Village & 0001 combination.'}
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Beneficiary Master Form"
              fields={[
                { fieldKey: 'state_name', label: 'State' },
                { fieldKey: 'district_name', label: 'District' },
                { fieldKey: 'tehsil_name', label: 'Tehsil' },
                { fieldKey: 'block_name', label: 'Block' },
                { fieldKey: 'cluster_name', label: 'Cluster' },
                { fieldKey: 'village_name', label: 'Village' },
                { fieldKey: 'gram_panchayat', label: 'Gram Panchayat' },
              ]}
            />
          </div>

          {formError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <ProjectGeoLinkSelector
              value={geo}
              onChange={handleGeoChange}
              compact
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

            {/* Shared Household Header Strip */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Home className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>Household Context (Applied to All Members Added Below)</span>
                </div>
                {isEditing &&
                  expectedUniqueIdPrefix &&
                  uniqueId.trim().toUpperCase() !==
                    nextCombinationUniqueId.trim().toUpperCase() &&
                  (!expectedUniqueIdPrefix ||
                    !uniqueId.trim().toUpperCase().startsWith(`${expectedUniqueIdPrefix}-`)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFamilyUniqueId(nextFamilyUniqueId);
                        setUniqueId(nextCombinationUniqueId);
                      }}
                      className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 underline whitespace-nowrap"
                    >
                      Generate Combination ID
                    </button>
                  )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Family Unique ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={isEditing ? familyUniqueId : nextFamilyUniqueId}
                    readOnly
                    placeholder="Auto: STATE-DIST-BLOCK-VIL-F0001"
                    className="w-full px-3 py-2.5 border border-blue-200 bg-blue-50/80 text-blue-950 rounded-lg text-sm font-mono font-bold cursor-not-allowed"
                    title="Auto-generated Household / Family Unique ID stored strictly as TEXT"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Social Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- Select Category --</option>
                    {BENEFICIARY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Samagra / Family Card ID
                  </label>
                  <input
                    type="text"
                    value={samagraId}
                    onChange={(e) => setSamagraId(e.target.value.slice(0, 40))}
                    placeholder="Optional TEXT"
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Hamlet / Tola
                  </label>
                  <input
                    type="text"
                    value={hamletTola}
                    onChange={(e) => setHamletTola(e.target.value)}
                    placeholder="e.g., Patel Tola"
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    PIN Code (TEXT)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    maxLength={6}
                    placeholder="6-digit PIN"
                    className={`w-full px-3 py-2.5 border rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 ${
                      pinCode.length > 0 && pinCode.length !== 6
                        ? 'border-rose-300 focus:ring-rose-500'
                        : 'border-gray-200 focus:ring-emerald-500'
                    }`}
                  />
                  {pinCode.length > 0 && pinCode.length !== 6 && (
                    <p className="text-[10px] text-rose-600 mt-0.5 font-medium">
                      Enter 6 digits ({pinCode.length}/6)
                    </p>
                  )}
                </div>
              </div>

              {(duplicateUniqueIdMatch ||
                (!isEditing && missingGeoForUniqueId.length > 0) ||
                uniqueIdValidationError) && (
                <p className="text-[11px] font-medium text-amber-800">
                  {duplicateUniqueIdMatch
                    ? `Duplicate Unique ID: already assigned to ${duplicateUniqueIdMatch.name}.`
                    : !isEditing && missingGeoForUniqueId.length > 0
                      ? `Select ${missingGeoForUniqueId.join(', ')} above to auto-generate Family & Member Unique IDs.`
                      : uniqueIdValidationError}
                </p>
              )}
            </div>

            {/* Tabular Beneficiary / Household Member Entry Sheet (1 Member = 1 Row) */}
            <div className="rounded-xl border border-[#B8CDFA] bg-white overflow-hidden">
              <div className="px-4 py-2.5 bg-[#E1E9FF] border-b border-[#B8CDFA] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TableIcon className="w-4 h-4 text-blue-700 shrink-0" />
                  <h3 className="text-xs font-bold text-slate-900">
                    {isEditing
                      ? 'Edit Beneficiary Row'
                      : `Beneficiary & Household Member Entry Table (${1 + additionalMembers.length} ${
                          additionalMembers.length === 0 ? 'Row' : 'Rows'
                        })`}
                  </h3>
                  <span className="text-[11px] text-slate-600 hidden sm:inline">
                    · 1 Member = 1 Row
                  </span>
                </div>
                {!isEditing && (
                  <button
                    type="button"
                    onClick={handleAddAdditionalMemberRow}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-900 bg-[#ACC9F8] hover:bg-[#97baf5] border border-[#7ea8f0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add Member Row</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      <th className="py-2.5 px-2.5 text-center w-10">#</th>
                      <th className="py-2.5 px-2.5 min-w-[215px]">Member Unique ID *</th>
                      <th className="py-2.5 px-2.5 min-w-[205px]">Beneficiary Name *</th>
                      <th className="py-2.5 px-2.5 min-w-[165px]">Relation with Head *</th>
                      <th className="py-2.5 px-2.5 text-center min-w-[65px]">Head</th>
                      <th className="py-2.5 px-2.5 text-center min-w-[72px]">Primary</th>
                      <th className="py-2.5 px-2.5 min-w-[180px]">Father / Husband Name</th>
                      <th className="py-2.5 px-2.5 min-w-[115px]">Gender *</th>
                      <th className="py-2.5 px-2.5 min-w-[148px]">Date of Birth</th>
                      <th className="py-2.5 px-2.5 min-w-[82px]">Age</th>
                      <th className="py-2.5 px-2.5 min-w-[140px]">Mobile (10-digit)</th>
                      <th className="py-2.5 px-2.5 min-w-[160px]">Aadhaar (12-digit)</th>
                      <th className="py-2.5 px-2.5 min-w-[150px]">Education</th>
                      <th className="py-2.5 px-2.5 min-w-[150px]">Occupation</th>
                      <th className="py-2.5 px-2.5 text-center min-w-[90px]">Row</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {/* Row #1: Head / Primary Member */}
                    <tr className="bg-white align-top">
                      <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-500 pt-4">
                        1
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={isEditing ? uniqueId : nextCombinationUniqueId}
                          readOnly
                          placeholder="Auto Member ID"
                          className={`w-full px-2.5 py-2.5 border rounded-md text-xs font-mono font-bold cursor-not-allowed ${
                            duplicateUniqueIdMatch ||
                            (!isEditing && missingGeoForUniqueId.length > 0) ||
                            uniqueIdValidationError
                              ? 'border-amber-300 bg-amber-50/70 text-amber-900'
                              : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Full Name with Surname"
                          required
                          className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        {(() => {
                          const hasOtherHead =
                            !isEditing && additionalMembers.some((m) => m.isHeadOfFamily);
                          return (
                            <select
                              value={relationWithHead}
                              onChange={(e) => {
                                const nextRel = e.target.value;
                                if (nextRel === SELF_HEAD_RELATION_VALUE && hasOtherHead) return;
                                setRelationWithHead(nextRel);
                                if (nextRel === SELF_HEAD_RELATION_VALUE) {
                                  setIsHeadOfFamily(true);
                                  setHeadOfHH('Yes');
                                  setAdditionalMembers((prev) =>
                                    prev.map((m) => ({
                                      ...m,
                                      isHeadOfFamily: false,
                                      ...(isSelfHeadRelation(m.relationWithHead)
                                        ? { relationWithHead: DEFAULT_OTHER_RELATION_VALUE }
                                        : {}),
                                    }))
                                  );
                                } else if (isHeadOfFamily) {
                                  setIsHeadOfFamily(false);
                                  setHeadOfHH('No');
                                }
                              }}
                              className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              {RELATION_WITH_HEAD_OPTIONS.map((rel) => (
                                <option
                                  key={rel}
                                  value={rel}
                                  disabled={rel === SELF_HEAD_RELATION_VALUE && hasOtherHead}
                                >
                                  {rel}
                                </option>
                              ))}
                            </select>
                          );
                        })()}
                      </td>
                      <td className="py-2 px-2.5 text-center pt-4">
                        <input
                          type="checkbox"
                          checked={isHeadOfFamily}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsHeadOfFamily(checked);
                            setHeadOfHH(checked ? 'Yes' : 'No');
                            if (checked) {
                              setRelationWithHead(SELF_HEAD_RELATION_VALUE);
                              setAdditionalMembers((prev) =>
                                prev.map((m) => ({
                                  ...m,
                                  isHeadOfFamily: false,
                                  ...(isSelfHeadRelation(m.relationWithHead)
                                    ? { relationWithHead: DEFAULT_OTHER_RELATION_VALUE }
                                    : {}),
                                }))
                              );
                            } else if (isSelfHeadRelation(relationWithHead)) {
                              setRelationWithHead(DEFAULT_OTHER_RELATION_VALUE);
                            }
                          }}
                          title="Mark as Head of Family"
                          className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-center pt-4">
                        <input
                          type="checkbox"
                          checked={isPrimaryBeneficiary}
                          onChange={(e) => setIsPrimaryBeneficiary(e.target.checked)}
                          title="Mark as Primary Farmer / Beneficiary"
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={fatherHusbandName}
                          onChange={(e) => setFatherHusbandName(e.target.value)}
                          placeholder="Father / Husband"
                          className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <select
                          value={gender}
                          onChange={(e) =>
                            setGender(e.target.value as 'Male' | 'Female' | 'Other' | '')
                          }
                          required
                          className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="">-- Select --</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="date"
                          value={dob}
                          onChange={(e) => {
                            const v = e.target.value;
                            setDob(v);
                            if (!v) {
                              setAge('');
                              return;
                            }
                            const computed = computeAgeFromDobText(v);
                            if (computed) setAge(computed);
                          }}
                          className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={age}
                          onChange={(e) => {
                            const nextAge = e.target.value.replace(/\D/g, '').slice(0, 3);
                            setAge(nextAge);
                            if (!nextAge) {
                              setDob('');
                              return;
                            }
                            const computedDob = computeDobFromAgeText(nextAge);
                            if (computedDob) setDob(computedDob);
                          }}
                          placeholder="Age"
                          className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="tel"
                          inputMode="numeric"
                          value={mobileNo}
                          onChange={(e) =>
                            setMobileNo(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          maxLength={10}
                          placeholder="10-digit Mobile"
                          className={`w-full px-2.5 py-2.5 border rounded-md text-sm font-mono focus:outline-none focus:ring-2 ${
                            mobileNo.length > 0 && mobileNo.length !== 10
                              ? 'border-rose-300 focus:ring-rose-500'
                              : 'border-gray-200 focus:ring-emerald-500'
                          }`}
                        />
                        {mobileNo.length > 0 && mobileNo.length !== 10 && (
                          <p className="text-[10px] text-rose-600 mt-0.5">{mobileNo.length}/10 digits</p>
                        )}
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={aadhaarNo}
                          onChange={(e) =>
                            setAadhaarNo(e.target.value.replace(/\D/g, '').slice(0, 12))
                          }
                          maxLength={12}
                          placeholder="12-digit Aadhaar"
                          className={`w-full px-2.5 py-2.5 border rounded-md text-sm font-mono focus:outline-none focus:ring-2 ${
                            duplicateAadhaarMatch || (aadhaarNo.length > 0 && aadhaarNo.length !== 12)
                              ? 'border-rose-400 focus:ring-rose-500'
                              : 'border-gray-200 focus:ring-emerald-500'
                          }`}
                        />
                        {duplicateAadhaarMatch ? (
                          <p className="text-[10px] text-rose-600 font-semibold mt-0.5">
                            Duplicate: {duplicateAadhaarMatch.name}
                          </p>
                        ) : (
                          aadhaarNo.length > 0 &&
                          aadhaarNo.length !== 12 && (
                            <p className="text-[10px] text-rose-600 mt-0.5">
                              {aadhaarNo.length}/12 digits
                            </p>
                          )
                        )}
                      </td>
                      <td className="py-2 px-2.5">
                        <select
                          value={education}
                          onChange={(e) => setEducation(e.target.value)}
                          className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="">-- Select --</option>
                          {EDUCATION_OPTIONS.map((ed) => (
                            <option key={ed} value={ed}>
                              {ed}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2.5">
                        <select
                          value={occupation}
                          onChange={(e) => setOccupation(e.target.value)}
                          className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="">-- Select --</option>
                          {OCCUPATION_OPTIONS.map((occ) => (
                            <option key={occ} value={occ}>
                              {occ}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2.5 text-center pt-4">
                        <span className="text-xs font-medium text-slate-400 whitespace-nowrap">
                          Primary Row
                        </span>
                      </td>
                    </tr>

                    {/* Additional Household Member Rows (#2, #3, ...) */}
                    {!isEditing &&
                      additionalMembers.map((member, idx) => {
                        const assignedMemberId = additionalMemberUniqueIds[idx] || '';
                        const memberCleanAadhaar = member.aadhaarNo.trim();
                        const memberDupDb =
                          /^\d{12}$/.test(memberCleanAadhaar) &&
                          beneficiaryPool.find(
                            (b) => String(b.aadhaarNo || '').trim() === memberCleanAadhaar
                          );
                        return (
                          <tr key={member.localKey} className="bg-blue-50/25 align-top">
                            <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-500 pt-4">
                              {idx + 2}
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                value={assignedMemberId}
                                readOnly
                                placeholder="Auto Member ID"
                                className="w-full px-2.5 py-2.5 border border-emerald-200 bg-emerald-50/70 text-emerald-900 rounded-md text-xs font-mono font-bold cursor-not-allowed"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                value={member.name}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    name: e.target.value,
                                  })
                                }
                                placeholder="Full Name with Surname"
                                className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              {(() => {
                                const otherRowHasHead =
                                  isHeadOfFamily ||
                                  additionalMembers.some(
                                    (other) =>
                                      other.localKey !== member.localKey && other.isHeadOfFamily
                                  );
                                return (
                                  <select
                                    value={member.relationWithHead}
                                    onChange={(e) => {
                                      const nextRel = e.target.value;
                                      if (nextRel === SELF_HEAD_RELATION_VALUE && otherRowHasHead) {
                                        return;
                                      }
                                      if (nextRel === SELF_HEAD_RELATION_VALUE) {
                                        setIsHeadOfFamily(false);
                                        setHeadOfHH('No');
                                        if (isSelfHeadRelation(relationWithHead)) {
                                          setRelationWithHead(DEFAULT_OTHER_RELATION_VALUE);
                                        }
                                        setAdditionalMembers((prev) =>
                                          prev.map((row) =>
                                            row.localKey === member.localKey
                                              ? {
                                                  ...row,
                                                  relationWithHead: SELF_HEAD_RELATION_VALUE,
                                                  isHeadOfFamily: true,
                                                }
                                              : {
                                                  ...row,
                                                  isHeadOfFamily: false,
                                                  ...(isSelfHeadRelation(row.relationWithHead)
                                                    ? {
                                                        relationWithHead:
                                                          DEFAULT_OTHER_RELATION_VALUE,
                                                      }
                                                    : {}),
                                                }
                                          )
                                        );
                                      } else {
                                        handleUpdateAdditionalMemberRow(member.localKey, {
                                          relationWithHead: nextRel,
                                          isHeadOfFamily: false,
                                        });
                                      }
                                    }}
                                    className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  >
                                    {RELATION_WITH_HEAD_OPTIONS.map((rel) => (
                                      <option
                                        key={rel}
                                        value={rel}
                                        disabled={
                                          rel === SELF_HEAD_RELATION_VALUE && otherRowHasHead
                                        }
                                      >
                                        {rel}
                                      </option>
                                    ))}
                                  </select>
                                );
                              })()}
                            </td>
                            <td className="py-2 px-2.5 text-center pt-4">
                              <input
                                type="checkbox"
                                checked={member.isHeadOfFamily}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  if (checked) {
                                    setIsHeadOfFamily(false);
                                    setHeadOfHH('No');
                                    if (isSelfHeadRelation(relationWithHead)) {
                                      setRelationWithHead(DEFAULT_OTHER_RELATION_VALUE);
                                    }
                                    setAdditionalMembers((prev) =>
                                      prev.map((row) =>
                                        row.localKey === member.localKey
                                          ? {
                                              ...row,
                                              isHeadOfFamily: true,
                                              relationWithHead: SELF_HEAD_RELATION_VALUE,
                                            }
                                          : {
                                              ...row,
                                              isHeadOfFamily: false,
                                              ...(isSelfHeadRelation(row.relationWithHead)
                                                ? {
                                                    relationWithHead:
                                                      DEFAULT_OTHER_RELATION_VALUE,
                                                  }
                                                : {}),
                                            }
                                      )
                                    );
                                  } else {
                                    handleUpdateAdditionalMemberRow(member.localKey, {
                                      isHeadOfFamily: false,
                                      ...(isSelfHeadRelation(member.relationWithHead)
                                        ? { relationWithHead: DEFAULT_OTHER_RELATION_VALUE }
                                        : {}),
                                    });
                                  }
                                }}
                                title="Mark as Head of Family"
                                className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-center pt-4">
                              <input
                                type="checkbox"
                                checked={member.isPrimaryBeneficiary}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    isPrimaryBeneficiary: e.target.checked,
                                  })
                                }
                                title="Mark as Primary Farmer / Beneficiary"
                                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                value={member.fatherHusbandName}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    fatherHusbandName: e.target.value,
                                  })
                                }
                                placeholder="Father / Husband"
                                className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <select
                                value={member.gender}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    gender: e.target.value as 'Male' | 'Female' | 'Other' | '',
                                  })
                                }
                                className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                <option value="">-- Select --</option>
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                                <option value="Other">Other</option>
                              </select>
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="date"
                                value={member.dob}
                                onChange={(e) => {
                                  const nextDob = e.target.value;
                                  const computed = computeAgeFromDobText(nextDob);
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    dob: nextDob,
                                    ...(!nextDob
                                      ? { age: '' }
                                      : computed
                                        ? { age: computed }
                                        : {}),
                                  });
                                }}
                                className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={member.age}
                                onChange={(e) => {
                                  const nextAge = e.target.value.replace(/\D/g, '').slice(0, 3);
                                  const computedDob = computeDobFromAgeText(nextAge);
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    age: nextAge,
                                    ...(!nextAge
                                      ? { dob: '' }
                                      : computedDob
                                        ? { dob: computedDob }
                                        : {}),
                                  });
                                }}
                                placeholder="Age"
                                className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="tel"
                                inputMode="numeric"
                                value={member.mobileNo}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    mobileNo: e.target.value.replace(/\D/g, '').slice(0, 10),
                                  })
                                }
                                maxLength={10}
                                placeholder="10-digit Mobile"
                                className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={member.aadhaarNo}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    aadhaarNo: e.target.value.replace(/\D/g, '').slice(0, 12),
                                  })
                                }
                                maxLength={12}
                                placeholder="12-digit Aadhaar"
                                className={`w-full px-2.5 py-2.5 border rounded-md text-sm font-mono bg-white focus:outline-none focus:ring-2 ${
                                  memberDupDb
                                    ? 'border-rose-400 focus:ring-rose-500'
                                    : 'border-gray-200 focus:ring-blue-500'
                                }`}
                              />
                              {memberDupDb && (
                                <p className="text-[10px] text-rose-600 font-semibold mt-0.5">
                                  Duplicate: {memberDupDb.name}
                                </p>
                              )}
                            </td>
                            <td className="py-2 px-2.5">
                              <select
                                value={member.education}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    education: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                <option value="">-- Select --</option>
                                {EDUCATION_OPTIONS.map((ed) => (
                                  <option key={ed} value={ed}>
                                    {ed}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2.5">
                              <select
                                value={member.occupation}
                                onChange={(e) =>
                                  handleUpdateAdditionalMemberRow(member.localKey, {
                                    occupation: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                <option value="">-- Select --</option>
                                {OCCUPATION_OPTIONS.map((occ) => (
                                  <option key={occ} value={occ}>
                                    {occ}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2.5 text-center pt-3.5">
                              <button
                                type="button"
                                onClick={() => handleRemoveAdditionalMemberRow(member.localKey)}
                                className="px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded inline-flex items-center gap-1 whitespace-nowrap transition"
                                title="Remove Member Row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              {!isEditing ? (
                <button
                  type="button"
                  onClick={handleAddAdditionalMemberRow}
                  className="px-3.5 py-2 border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-900 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add Member Row</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex flex-wrap items-center gap-3">
                {isEditing && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-5 py-2 border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg text-sm font-semibold whitespace-nowrap transition"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2 bg-[#ACC9F8] hover:bg-[#97baf5] disabled:opacity-60 text-slate-900 border border-[#7ea8f0] rounded-lg text-sm font-bold shadow-sm transition flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  {submitting
                    ? 'Saving...'
                    : isEditing
                      ? 'Update Beneficiary'
                      : additionalMembers.length > 0
                        ? `Register Family (${1 + additionalMembers.length} Members)`
                        : 'Register Farmer / Family'}
                </button>
              </div>
            </div>
          </form>

          {isEditing && editId && (
            <BeneficiaryDocumentsPanel
              beneficiaryId={editId}
              canModify={true}
            />
          )}
        </div>
      )}

      {/* Bottom Section (Below Form): Full Beneficiary Register Directory with Dropdown Selection & Pagination (Max 200/page) */}
      {!hideSummaryTable && (
        <div
          ref={directorySectionRef}
          className="bg-white rounded-2xl border border-[#B8CDFA] shadow-sm overflow-hidden"
        >
          {/* Directory Header Bar */}
          <div className="px-6 py-4 border-b border-[#B8CDFA] flex flex-wrap items-center justify-between gap-4 bg-[#E1E9FF]">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/90 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    Beneficiary Register Directory
                  </h2>
                  <span className="text-xs font-semibold text-slate-700 font-mono tabular-nums">
                    ({beneficiaries.length} {beneficiaries.length === 1 ? 'member' : 'members'} ·{' '}
                    {dropdownOptions.familyOpts.length}{' '}
                    {dropdownOptions.familyOpts.length === 1 ? 'family' : 'families'})
                  </span>
                </div>
                <p className="text-xs text-slate-700 mt-0.5">
                  {viewMode === 'combined'
                    ? `Combined Records · Showing ${totalEntries === 0 ? 0 : startIndex + 1}–${endIndex} of ${totalEntries} rows (1 Beneficiary = 1 Row)`
                    : `Family View · Showing ${totalEntries === 0 ? 0 : startIndex + 1}–${endIndex} of ${totalEntries} families in tabular form`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hideEntryForm && onShowEntryForm && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3 py-1.5 bg-[#ACC9F8] hover:bg-[#97baf5] text-slate-900 border border-[#7ea8f0] rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Register Beneficiary</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowDropdownFilters((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  showDropdownFilters || activeDropdownFilterCount > 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>
                  Dropdown Filters
                  {activeDropdownFilterCount > 0 ? ` (${activeDropdownFilterCount})` : ''}
                </span>
                {showDropdownFilters ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-gray-200 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              )}

              <button
                type="button"
                onClick={onExportCSV}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#ACC9F8] hover:bg-[#97baf5] border border-[#7ea8f0] rounded-lg text-xs font-bold text-slate-900 whitespace-nowrap shrink-0 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Dedicated Two-Tab Strip: Combined Records vs Family View (All Families Tabular) */}
          <div className="px-6 pt-3 bg-slate-50/80 border-b border-[#B8CDFA] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('combined')}
              className={`px-4 py-2 rounded-t-lg text-xs font-bold border border-b-0 inline-flex items-center gap-2 whitespace-nowrap transition ${
                viewMode === 'combined'
                  ? 'bg-white text-slate-900 border-[#B8CDFA] -mb-px pb-2.5'
                  : 'bg-slate-100/70 text-slate-600 border-transparent hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5 text-blue-700" />
              <span>Combined Records ({beneficiaries.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('family');
                setFamilyInlineError(null);
              }}
              className={`px-4 py-2 rounded-t-lg text-xs font-bold border border-b-0 inline-flex items-center gap-2 whitespace-nowrap transition ${
                viewMode === 'family'
                  ? 'bg-white text-slate-900 border-[#B8CDFA] -mb-px pb-2.5'
                  : 'bg-slate-100/70 text-slate-600 border-transparent hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              <Home className="w-3.5 h-3.5 text-emerald-700" />
              <span>Family View ({dropdownOptions.familyOpts.length} Families)</span>
            </button>
          </div>

          {/* Shared Search & Page-Size Bar (Applies to both Combined Records and Family View) */}
          <div className="px-6 py-3.5 border-b border-[#B8CDFA] bg-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[240px] max-w-md flex items-center gap-2">
                  <Search className="h-4 w-4 text-gray-400 shrink-0" />
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      placeholder="Search by Name, Family ID, Member ID, Aadhaar, Mobile, Village..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-3 pr-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Family Unique ID Filter */}
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="beneficiary-family-select"
                      className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
                    >
                      Family ID:
                    </label>
                    <select
                      id="beneficiary-family-select"
                      value={familyFilter}
                      onChange={(e) => setFamilyFilter(e.target.value)}
                      className={`px-2.5 py-1.5 border rounded-lg text-xs max-w-[250px] focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        familyFilter !== 'All'
                          ? 'bg-blue-50 border-blue-300 text-blue-950 font-semibold'
                          : 'bg-white border-gray-200 text-slate-700'
                      }`}
                    >
                      <option value="All">
                        All Families ({dropdownOptions.familyOpts.length})
                      </option>
                      {dropdownOptions.familyOpts.map((f) => (
                        <option key={f.familyId} value={f.familyId}>
                          {f.familyId} — {f.headName} ({f.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Quick Beneficiary Dropdown Selector */}
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="beneficiary-quick-select"
                      className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
                    >
                      Select Beneficiary:
                    </label>
                    <select
                      id="beneficiary-quick-select"
                      value={selectedBeneficiaryId}
                      onChange={(e) => setSelectedBeneficiaryId(e.target.value)}
                      className={`px-2.5 py-1.5 border rounded-lg text-xs max-w-[250px] focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                        selectedBeneficiaryId !== 'All'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                          : 'bg-white border-gray-200 text-slate-700'
                      }`}
                    >
                      <option value="All">
                        All Beneficiaries ({dropdownOptions.quickBeneficiaryOpts.length})
                      </option>
                      {dropdownOptions.quickBeneficiaryOpts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} — #{b.uniqueId} ({b.village || b.villageName || '—'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Per-Page Dropdown (Max 200) */}
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="beneficiary-page-size"
                      className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
                    >
                      Show / Page:
                    </label>
                    <select
                      id="beneficiary-page-size"
                      value={effectivePageSize}
                      onChange={(e) => {
                        const next = Math.min(
                          MAX_PAGE_SIZE,
                          Math.max(1, Number(e.target.value) || MAX_PAGE_SIZE)
                        );
                        setPageSize(next);
                      }}
                      className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {PAGE_SIZE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt} {opt === MAX_PAGE_SIZE ? '(Max 200)' : 'entries'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Dropdown Selection Filters Panel */}
              {showDropdownFilters && (
                <div className="px-6 py-4 border-b border-[#B8CDFA] bg-slate-50/80">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {/* 1. Organization */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Organization
                      </label>
                      <select
                        value={organizationFilter}
                        onChange={(e) => {
                          setOrganizationFilter(e.target.value);
                          setProjectFilter('All');
                          setStateFilter('All');
                          setDistrictFilter('All');
                          setTehsilFilter('All');
                          setBlockFilter('All');
                          setClusterFilter('All');
                          setGramPanchayatFilter('All');
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          organizationFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All Organizations ({dropdownOptions.organizationOpts.length})
                        </option>
                        {dropdownOptions.organizationOpts.map((org) => (
                          <option key={org} value={org}>
                            {org}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 2. Project */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Project
                      </label>
                      <select
                        value={projectFilter}
                        onChange={(e) => {
                          setProjectFilter(e.target.value);
                          setStateFilter('All');
                          setDistrictFilter('All');
                          setTehsilFilter('All');
                          setBlockFilter('All');
                          setClusterFilter('All');
                          setGramPanchayatFilter('All');
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          projectFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All Projects ({dropdownOptions.projectOpts.length})
                        </option>
                        {dropdownOptions.projectOpts.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 3. State */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        State
                      </label>
                      <select
                        value={stateFilter}
                        onChange={(e) => {
                          setStateFilter(e.target.value);
                          setDistrictFilter('All');
                          setTehsilFilter('All');
                          setBlockFilter('All');
                          setClusterFilter('All');
                          setGramPanchayatFilter('All');
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          stateFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">All States ({dropdownOptions.stateOpts.length})</option>
                        {dropdownOptions.stateOpts.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* District */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        District
                      </label>
                      <select
                        value={districtFilter}
                        onChange={(e) => {
                          setDistrictFilter(e.target.value);
                          setTehsilFilter('All');
                          setBlockFilter('All');
                          setClusterFilter('All');
                          setGramPanchayatFilter('All');
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          districtFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All Districts ({dropdownOptions.districtOpts.length})
                        </option>
                        {dropdownOptions.districtOpts.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Tehsil */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Tehsil
                      </label>
                      <select
                        value={tehsilFilter}
                        onChange={(e) => {
                          setTehsilFilter(e.target.value);
                          setBlockFilter('All');
                          setClusterFilter('All');
                          setGramPanchayatFilter('All');
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          tehsilFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All Tehsils ({dropdownOptions.tehsilOpts.length})
                        </option>
                        {dropdownOptions.tehsilOpts.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Block */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Block
                      </label>
                      <select
                        value={blockFilter}
                        onChange={(e) => {
                          setBlockFilter(e.target.value);
                          setClusterFilter('All');
                          setGramPanchayatFilter('All');
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          blockFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All Blocks ({dropdownOptions.blockOpts.length})
                        </option>
                        {dropdownOptions.blockOpts.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Cluster */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Cluster
                      </label>
                      <select
                        value={clusterFilter}
                        onChange={(e) => {
                          setClusterFilter(e.target.value);
                          setGramPanchayatFilter('All');
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          clusterFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All Clusters ({dropdownOptions.clusterOpts.length})
                        </option>
                        {dropdownOptions.clusterOpts.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Gram Panchayat */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Gram Panchayat
                      </label>
                      <select
                        value={gramPanchayatFilter}
                        onChange={(e) => {
                          setGramPanchayatFilter(e.target.value);
                          setVillageFilter('All');
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          gramPanchayatFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All GP ({dropdownOptions.gpOpts.length})
                        </option>
                        {dropdownOptions.gpOpts.map((gp) => (
                          <option key={gp} value={gp}>
                            {gp}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Village */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Village
                      </label>
                      <select
                        value={villageFilter}
                        onChange={(e) => {
                          setVillageFilter(e.target.value);
                          setSelectedBeneficiaryId('All');
                        }}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          villageFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">
                          All Villages ({dropdownOptions.villageOpts.length})
                        </option>
                        {dropdownOptions.villageOpts.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Gender */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Gender
                      </label>
                      <select
                        value={genderFilter}
                        onChange={(e) => setGenderFilter(e.target.value)}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          genderFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">All Genders</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    {/* Category */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Category
                      </label>
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          categoryFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">All Categories</option>
                        {dropdownOptions.categoryOpts.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Head of Household */}
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Head of HH
                      </label>
                      <select
                        value={headOfHHFilter}
                        onChange={(e) => setHeadOfHHFilter(e.target.value)}
                        className={`w-full px-2.5 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          headOfHHFilter !== 'All'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-white border-gray-200 text-slate-700'
                        }`}
                      >
                        <option value="All">All (Yes / No)</option>
                        <option value="Yes">Yes</option>
                        <option value="No">No</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

          {viewMode === 'combined' ? (
            <>
              {/* Combined Records Table: Strictly 1 Beneficiary = 1 Single Horizontal Row */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#E1E9FF] border-b border-[#B8CDFA] text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                      <th className="py-2.5 px-3 text-center">S.N.</th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('familyUniqueId')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Family Unique ID</span>
                          {renderSortIcon('familyUniqueId')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 text-center">Family Size</th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('uniqueId')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Member Unique ID</span>
                          {renderSortIcon('uniqueId')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('name')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Beneficiary Name</span>
                          {renderSortIcon('name')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">Relation with Head</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('fatherHusbandName')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Father / Husband</span>
                          {renderSortIcon('fatherHusbandName')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('gender')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Gender</span>
                          {renderSortIcon('gender')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 text-center">Age</th>
                      <th className="py-2.5 px-3">DOB</th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('category')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Category</span>
                          {renderSortIcon('category')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">Mobile No.</th>
                      <th className="py-2.5 px-3">Aadhaar No.</th>
                      <th className="py-2.5 px-3">Samagra ID</th>
                      <th className="py-2.5 px-3">Education</th>
                      <th className="py-2.5 px-3">Occupation</th>
                      <th className="py-2.5 px-3">Organization</th>
                      <th className="py-2.5 px-3">Project</th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('stateName')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>State</span>
                          {renderSortIcon('stateName')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('districtName')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>District</span>
                          {renderSortIcon('districtName')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">Tehsil</th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('blockName')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Block</span>
                          {renderSortIcon('blockName')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('cluster')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Cluster</span>
                          {renderSortIcon('cluster')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('gramPanchayat')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Gram Panchayat</span>
                          {renderSortIcon('gramPanchayat')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleToggleSort('village')}
                          className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                        >
                          <span>Village</span>
                          {renderSortIcon('village')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">Hamlet / Tola</th>
                      <th className="py-2.5 px-3">PIN Code</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#B8CDFA] text-xs">
                    {paginatedRows.length === 0 ? (
                      <tr>
                        <td colSpan={29} className="px-6 py-12 text-center">
                          <Users className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                          <p className="text-sm font-medium text-gray-600">
                            {beneficiaries.length === 0
                              ? 'No beneficiaries registered yet'
                              : 'No beneficiaries match the selected filters'}
                          </p>
                          <p className="text-xs text-gray-400 mt-1">
                            {beneficiaries.length === 0
                              ? 'Use the Beneficiary Register form above to register farmers & families.'
                              : 'Try adjusting your search or resetting the dropdown filters above.'}
                          </p>
                          {hasAnyFilter && (
                            <button
                              type="button"
                              onClick={handleClearAllFilters}
                              className="mt-3 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition"
                            >
                              Clear All Filters
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      paginatedRows.map((b, idx) => {
                        const serialNumber = startIndex + idx + 1;
                        const rowVillage = b.village || b.villageName || '—';
                        const rowCluster = b.clusterName || b.cluster || '';
                        const isRowEditable = canEditRecordForProfile(profile, b);
                        const rowFamilyId = resolveBeneficiaryFamilyUniqueId(b);
                        const familyMembers = rowFamilyId
                          ? familyMembersByFamilyId.get(rowFamilyId) || [b]
                          : [b];
                        const totalFamilyMembers = familyMembers.length;
                        const isHead = Boolean(
                          b.isHeadOfFamily ||
                            b.headOfHH === 'Yes' ||
                            isSelfHeadRelation(b.relationWithHead)
                        );
                        const roleParts = [
                          isHead ? 'Head' : null,
                          b.isPrimaryBeneficiary !== false ? 'Primary' : null,
                        ].filter(Boolean);
                        const roleLabel = roleParts.length > 0 ? roleParts.join(' · ') : 'Member';

                        return (
                          <tr
                            key={b.id}
                            className={`border-b border-[#B8CDFA] whitespace-nowrap transition-colors ${
                              isEditing && editId === b.id
                                ? 'bg-emerald-50/70 hover:bg-emerald-50'
                                : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500">
                              {serialNumber}
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => rowFamilyId && openHouseholdInFamilyView(rowFamilyId, false)}
                                className="inline-flex items-center gap-1 bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 font-mono text-[11px] px-2 py-0.5 rounded font-bold transition"
                                title="Open this household in Family View"
                              >
                                <Home className="w-3 h-3 text-blue-700 shrink-0" />
                                <span>{rowFamilyId || '—'}</span>
                              </button>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => rowFamilyId && openHouseholdInFamilyView(rowFamilyId, false)}
                                className="text-[11px] font-bold font-mono tabular-nums text-indigo-700 hover:text-indigo-900 underline"
                                title="Open Family View for this household"
                              >
                                {totalFamilyMembers}{' '}
                                {totalFamilyMembers === 1 ? 'Member' : 'Members'}
                              </button>
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] font-bold text-emerald-900">
                              {b.uniqueId}
                            </td>
                            <td className="py-2 px-3 font-semibold text-gray-900">
                              {b.name?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.relationWithHead?.trim() ||
                                (isHead ? SELF_HEAD_RELATION_VALUE : '—')}
                            </td>
                            <td className="py-2 px-3 text-slate-700 font-medium">
                              {roleLabel}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.fatherHusbandName?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.gender?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-700">
                              {b.age?.trim() ? `${b.age.trim()} yrs` : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600">
                              {b.dob?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.category?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700">
                              {b.mobileNo?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700">
                              {b.aadhaarNo?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600">
                              {b.samagraId?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.education?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.occupation?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.organizationName?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.projectName?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.stateName?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-800 font-medium">
                              {b.districtName?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.tehsilName?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-800">
                              {b.blockName?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {rowCluster.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {b.gramPanchayat?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900">
                              {rowVillage.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {b.hamletTola?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600">
                              {b.pinCode?.trim() || '—'}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <span className="inline-flex items-center gap-1">
                                {isRowEditable && rowFamilyId && (
                                  <button
                                    type="button"
                                    onClick={() => openHouseholdInFamilyView(rowFamilyId, true)}
                                    className="px-2 py-1 bg-[#ACC9F8] hover:bg-[#97baf5] text-slate-900 border border-[#7ea8f0] rounded text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition"
                                    title={`Add member row to ${rowFamilyId} in Family View`}
                                  >
                                    <UserPlus className="w-3 h-3" />
                                    <span>+ Add Member</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setViewRecord(b)}
                                  className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                                  title="Open & View Details"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {isRowEditable ? (
                                  <button
                                    type="button"
                                    onClick={() => handleEdit(b)}
                                    className="p-1.5 bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-emerald-700 rounded transition"
                                    title="Edit Beneficiary"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <span
                                    className="p-1.5 bg-slate-50 text-slate-300 rounded cursor-not-allowed inline-flex"
                                    title="View-only: belongs to another village"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                  </span>
                                )}
                                {permissions?.canDeleteRecords && isRowEditable && (
                                  <button
                                    type="button"
                                    disabled={deletingId === b.id}
                                    onClick={() => setDeleteTarget(b)}
                                    className="p-1.5 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 disabled:opacity-50 rounded inline-flex items-center gap-0.5 transition"
                                    title="Delete Beneficiary (requires Math CAPTCHA)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <CaptchaLockIndicator size="xs" />
                                  </button>
                                )}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer (Max 200 entries per page) */}
              <div className="px-6 py-3.5 border-t border-[#B8CDFA] bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Showing{' '}
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {totalEntries === 0 ? 0 : startIndex + 1}
                  </span>{' '}
                  to{' '}
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {endIndex}
                  </span>{' '}
                  of{' '}
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {totalEntries}
                  </span>{' '}
                  entries · Page{' '}
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {safePage}
                  </span>{' '}
                  of{' '}
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {totalPages}
                  </span>
                  {` · ${uniqueFamilyCountInView} families`}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {totalPages > 1 && (
                    <div className="flex items-center gap-1.5 mr-1">
                      <label
                        htmlFor="beneficiary-jump-page"
                        className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
                      >
                        Go to Page:
                      </label>
                      <select
                        id="beneficiary-jump-page"
                        value={safePage}
                        onChange={(e) => handlePageChange(Number(e.target.value) || 1)}
                        className="px-2 py-1 border border-gray-200 rounded-lg text-xs font-mono bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                          <option key={p} value={p}>
                            Page {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => handlePageChange(1)}
                      className="p-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
                      title="First Page"
                      aria-label="First Page"
                    >
                      <ChevronsLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => handlePageChange(safePage - 1)}
                      className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1 transition"
                      title="Previous Page"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Prev</span>
                    </button>

                    {pageNumbers.map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-1.5 text-xs text-slate-400 select-none"
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => handlePageChange(item)}
                          className={`min-w-[30px] h-7 px-2 rounded-lg text-xs font-semibold font-mono tabular-nums border transition ${
                            item === safePage
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                              : 'bg-white border-gray-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => handlePageChange(safePage + 1)}
                      className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1 transition"
                      title="Next Page"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => handlePageChange(totalPages)}
                      className="p-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
                      title="Last Page"
                      aria-label="Last Page"
                    >
                      <ChevronsRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* Family View Tab: All Families in Tabular Form + Expandable Single Household Sheet with "+ Add Member Row" */
            (() => {
              const currentIdx = filteredFamilyRows.findIndex(
                (f) => f.familyId === selectedHouseholdId
              );
              const householdMembers = selectedHouseholdId
                ? familyMembersByFamilyId.get(selectedHouseholdId) || []
                : [];
              const householdHead =
                householdMembers.find(
                  (m) =>
                    m.isHeadOfFamily ||
                    m.headOfHH === 'Yes' ||
                    isSelfHeadRelation(m.relationWithHead)
                ) || householdMembers[0];
              const canEditHousehold = Boolean(
                householdHead && canEditRecordForProfile(profile, householdHead)
              );

              return (
                <div>
                  {/* Selected / Expanded Single Household Member Sheet (Shown when a family is selected or + Add Member clicked) */}
                  {selectedHouseholdId && householdHead && (
                    <div className="border-b-2 border-[#7ea8f0] bg-blue-50/20">
                      <div className="px-6 py-3 border-b border-[#B8CDFA] bg-[#E1E9FF] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            <Home className="w-4 h-4 text-blue-700 shrink-0" />
                            <span>Selected Household:</span>
                          </span>
                          <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-white border border-blue-200 text-blue-950">
                            {selectedHouseholdId}
                          </span>
                          <span className="text-xs font-semibold text-slate-800">
                            {householdHead.name} · {householdMembers.length}{' '}
                            {householdMembers.length === 1 ? 'Member' : 'Members'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {filteredFamilyRows.length > 1 && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={currentIdx <= 0}
                                onClick={() => {
                                  if (currentIdx > 0) {
                                    setSelectedHouseholdId(
                                      filteredFamilyRows[currentIdx - 1].familyId
                                    );
                                    setFamilyInlineRows([]);
                                    setFamilyInlineError(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                                title="Previous Family"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                <span>Prev</span>
                              </button>
                              <button
                                type="button"
                                disabled={
                                  currentIdx < 0 || currentIdx >= filteredFamilyRows.length - 1
                                }
                                onClick={() => {
                                  if (
                                    currentIdx >= 0 &&
                                    currentIdx < filteredFamilyRows.length - 1
                                  ) {
                                    setSelectedHouseholdId(
                                      filteredFamilyRows[currentIdx + 1].familyId
                                    );
                                    setFamilyInlineRows([]);
                                    setFamilyInlineError(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                                title="Next Family"
                              >
                                <span>Next</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {canEditHousehold && (
                            <button
                              type="button"
                              onClick={() => handleAddFamilyInlineRow(selectedHouseholdId)}
                              className="px-3 py-1.5 bg-[#ACC9F8] hover:bg-[#97baf5] text-slate-900 border border-[#7ea8f0] rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ Add Member Row</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedHouseholdId('');
                              setFamilyInlineRows([]);
                              setFamilyInlineError(null);
                            }}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-gray-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition"
                            title="Close Household Member Sheet"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Close</span>
                          </button>
                        </div>
                      </div>

                      {/* Single Household Context Strip */}
                      <div className="px-6 py-2.5 bg-white border-b border-[#B8CDFA] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                            Project · Organization · Category
                          </span>
                          <span className="text-slate-800 font-medium">
                            {[
                              householdHead.projectName,
                              householdHead.organizationName,
                              householdHead.category,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </span>
                        </div>
                        <div className="lg:col-span-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                            Household Location
                          </span>
                          <span className="text-slate-800">
                            {[
                              householdHead.village || householdHead.villageName,
                              householdHead.gramPanchayat
                                ? `GP: ${householdHead.gramPanchayat}`
                                : '',
                              householdHead.blockName,
                              householdHead.districtName,
                              householdHead.stateName,
                              householdHead.pinCode ? `PIN: ${householdHead.pinCode}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </span>
                        </div>
                      </div>

                      {/* Single Household Member Table (1 Member = 1 Row + Inline Add Rows) */}
                      <div className="overflow-x-auto bg-white">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-[#B8CDFA] text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                              <th className="py-2 px-3 text-center">S.N.</th>
                              <th className="py-2 px-3 min-w-[185px]">Member Unique ID</th>
                              <th className="py-2 px-3 min-w-[185px]">Member Name</th>
                              <th className="py-2 px-3 min-w-[145px]">Relation with Head</th>
                              <th className="py-2 px-3 text-center">Head</th>
                              <th className="py-2 px-3 text-center">Primary</th>
                              <th className="py-2 px-3 min-w-[165px]">Father / Husband</th>
                              <th className="py-2 px-3 min-w-[105px]">Gender</th>
                              <th className="py-2 px-3 min-w-[130px]">DOB</th>
                              <th className="py-2 px-3 min-w-[70px]">Age</th>
                              <th className="py-2 px-3 min-w-[125px]">Mobile No.</th>
                              <th className="py-2 px-3 min-w-[145px]">Aadhaar No.</th>
                              <th className="py-2 px-3">Samagra ID</th>
                              <th className="py-2 px-3 min-w-[135px]">Education</th>
                              <th className="py-2 px-3 min-w-[135px]">Occupation</th>
                              <th className="py-2 px-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#B8CDFA] text-xs">
                            {householdMembers.map((m, idx) => {
                              const mEditable = canEditRecordForProfile(profile, m);
                              const mIsHead = Boolean(
                                m.isHeadOfFamily ||
                                  m.headOfHH === 'Yes' ||
                                  isSelfHeadRelation(m.relationWithHead)
                              );
                              return (
                                <tr
                                  key={m.id}
                                  className={`border-b border-[#B8CDFA] whitespace-nowrap transition-colors ${
                                    isEditing && editId === m.id
                                      ? 'bg-emerald-50/70 hover:bg-emerald-50'
                                      : 'hover:bg-slate-50/80'
                                  }`}
                                >
                                  <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px] font-bold text-emerald-900">
                                    {m.uniqueId}
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-slate-900">
                                    {m.name}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700">
                                    {m.relationWithHead ||
                                      (mIsHead ? SELF_HEAD_RELATION_VALUE : '—')}
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    {mIsHead ? (
                                      <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                                        <Crown className="w-3 h-3" />
                                        <span>Yes</span>
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">No</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    {m.isPrimaryBeneficiary !== false ? (
                                      <span className="text-emerald-700 font-semibold">Yes</span>
                                    ) : (
                                      <span className="text-slate-400">No</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700">
                                    {m.fatherHusbandName || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700">{m.gender || '—'}</td>
                                  <td className="py-2 px-3 font-mono text-slate-600">
                                    {m.dob || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-700">
                                    {m.age ? `${m.age} yrs` : '—'}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-slate-700">
                                    {m.mobileNo || '—'}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-slate-700">
                                    {m.aadhaarNo || '—'}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-slate-600">
                                    {m.samagraId || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700">
                                    {m.education || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700">
                                    {m.occupation || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setViewRecord(m)}
                                        className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                                        title="View Details"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                      {mEditable ? (
                                        <button
                                          type="button"
                                          onClick={() => handleEdit(m)}
                                          className="p-1.5 bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-emerald-700 rounded transition"
                                          title="Edit Member"
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                      ) : (
                                        <span
                                          className="p-1.5 bg-slate-50 text-slate-300 rounded cursor-not-allowed inline-flex"
                                          title="View-only: belongs to another village"
                                        >
                                          <Lock className="w-3.5 h-3.5" />
                                        </span>
                                      )}
                                      {permissions?.canDeleteRecords && mEditable && (
                                        <button
                                          type="button"
                                          disabled={deletingId === m.id}
                                          onClick={() => setDeleteTarget(m)}
                                          className="p-1.5 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 disabled:opacity-50 rounded inline-flex items-center gap-0.5 transition"
                                          title="Delete Member (requires Math CAPTCHA)"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <CaptchaLockIndicator size="xs" />
                                        </button>
                                      )}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}

                            {/* Inline "+ Add Member Row" Editable Rows */}
                            {familyInlineRows.map((row, rIdx) => {
                              const nextUid = familyInlineMemberUniqueIds[rIdx] || '';
                              const cleanAadhaar = row.aadhaarNo.trim();
                              const dupMatch =
                                /^\d{12}$/.test(cleanAadhaar) &&
                                beneficiaryPool.find(
                                  (b) => String(b.aadhaarNo || '').trim() === cleanAadhaar
                                );
                              return (
                                <tr key={row.localKey} className="bg-blue-50/40 align-top">
                                  <td className="py-2 px-3 text-center font-mono font-bold text-blue-700 pt-4">
                                    {householdMembers.length + rIdx + 1}
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      value={nextUid}
                                      readOnly
                                      className="w-full px-2.5 py-2.5 border border-emerald-200 bg-emerald-50/80 text-emerald-900 rounded-md text-xs font-mono font-bold cursor-not-allowed"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      value={row.name}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          name: e.target.value,
                                        })
                                      }
                                      placeholder="Member Full Name *"
                                      autoFocus={rIdx === 0}
                                      className="w-full px-3 py-2.5 border border-blue-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    {(() => {
                                      const householdAlreadyHasHead = householdMembers.some(
                                        (hm) =>
                                          hm.isHeadOfFamily ||
                                          hm.headOfHH === 'Yes' ||
                                          isSelfHeadRelation(hm.relationWithHead)
                                      );
                                      const otherInlineHasHead = familyInlineRows.some(
                                        (other) =>
                                          other.localKey !== row.localKey && other.isHeadOfFamily
                                      );
                                      const disableSelfHead =
                                        householdAlreadyHasHead || otherInlineHasHead;
                                      return (
                                        <select
                                          value={row.relationWithHead}
                                          onChange={(e) => {
                                            const nextRel = e.target.value;
                                            if (
                                              nextRel === SELF_HEAD_RELATION_VALUE &&
                                              disableSelfHead
                                            ) {
                                              return;
                                            }
                                            if (nextRel === SELF_HEAD_RELATION_VALUE) {
                                              setFamilyInlineRows((prev) =>
                                                prev.map((r) =>
                                                  r.localKey === row.localKey
                                                    ? {
                                                        ...r,
                                                        relationWithHead:
                                                          SELF_HEAD_RELATION_VALUE,
                                                        isHeadOfFamily: true,
                                                      }
                                                    : {
                                                        ...r,
                                                        isHeadOfFamily: false,
                                                        ...(isSelfHeadRelation(r.relationWithHead)
                                                          ? {
                                                              relationWithHead:
                                                                DEFAULT_OTHER_RELATION_VALUE,
                                                            }
                                                          : {}),
                                                      }
                                                )
                                              );
                                            } else {
                                              handleUpdateFamilyInlineRow(row.localKey, {
                                                relationWithHead: nextRel,
                                                isHeadOfFamily: false,
                                              });
                                            }
                                          }}
                                          className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                          {RELATION_WITH_HEAD_OPTIONS.map((rel) => (
                                            <option
                                              key={rel}
                                              value={rel}
                                              disabled={
                                                rel === SELF_HEAD_RELATION_VALUE &&
                                                disableSelfHead
                                              }
                                            >
                                              {rel}
                                            </option>
                                          ))}
                                        </select>
                                      );
                                    })()}
                                  </td>
                                  <td className="py-2 px-3 text-center pt-4">
                                    <input
                                      type="checkbox"
                                      checked={row.isHeadOfFamily}
                                      disabled={householdMembers.some(
                                        (hm) =>
                                          hm.isHeadOfFamily ||
                                          hm.headOfHH === 'Yes' ||
                                          isSelfHeadRelation(hm.relationWithHead)
                                      )}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        if (checked) {
                                          setFamilyInlineRows((prev) =>
                                            prev.map((r) =>
                                              r.localKey === row.localKey
                                                ? {
                                                    ...r,
                                                    isHeadOfFamily: true,
                                                    relationWithHead: SELF_HEAD_RELATION_VALUE,
                                                  }
                                                : {
                                                    ...r,
                                                    isHeadOfFamily: false,
                                                    ...(isSelfHeadRelation(r.relationWithHead)
                                                      ? {
                                                          relationWithHead:
                                                            DEFAULT_OTHER_RELATION_VALUE,
                                                        }
                                                      : {}),
                                                  }
                                            )
                                          );
                                        } else {
                                          handleUpdateFamilyInlineRow(row.localKey, {
                                            isHeadOfFamily: false,
                                            ...(isSelfHeadRelation(row.relationWithHead)
                                              ? {
                                                  relationWithHead: DEFAULT_OTHER_RELATION_VALUE,
                                                }
                                              : {}),
                                          });
                                        }
                                      }}
                                      className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 disabled:opacity-40 disabled:cursor-not-allowed"
                                    />
                                  </td>
                                  <td className="py-2 px-3 text-center pt-4">
                                    <input
                                      type="checkbox"
                                      checked={row.isPrimaryBeneficiary}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          isPrimaryBeneficiary: e.target.checked,
                                        })
                                      }
                                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      value={row.fatherHusbandName}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          fatherHusbandName: e.target.value,
                                        })
                                      }
                                      placeholder="Father / Husband"
                                      className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <select
                                      value={row.gender}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          gender: e.target.value as
                                            | 'Male'
                                            | 'Female'
                                            | 'Other'
                                            | '',
                                        })
                                      }
                                      className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                      <option value="">-- Select * --</option>
                                      <option value="Male">Male</option>
                                      <option value="Female">Female</option>
                                      <option value="Other">Other</option>
                                    </select>
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="date"
                                      value={row.dob}
                                      onChange={(e) => {
                                        const nextDob = e.target.value;
                                        const computed = computeAgeFromDobText(nextDob);
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          dob: nextDob,
                                          ...(!nextDob
                                            ? { age: '' }
                                            : computed
                                              ? { age: computed }
                                              : {}),
                                        });
                                      }}
                                      className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={row.age}
                                      onChange={(e) => {
                                        const nextAge = e.target.value
                                          .replace(/\D/g, '')
                                          .slice(0, 3);
                                        const computedDob = computeDobFromAgeText(nextAge);
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          age: nextAge,
                                          ...(!nextAge
                                            ? { dob: '' }
                                            : computedDob
                                              ? { dob: computedDob }
                                              : {}),
                                        });
                                      }}
                                      placeholder="Age"
                                      className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="tel"
                                      inputMode="numeric"
                                      value={row.mobileNo}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          mobileNo: e.target.value.replace(/\D/g, '').slice(0, 10),
                                        })
                                      }
                                      maxLength={10}
                                      placeholder="10-digit Mobile"
                                      className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={row.aadhaarNo}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          aadhaarNo: e.target.value.replace(/\D/g, '').slice(0, 12),
                                        })
                                      }
                                      maxLength={12}
                                      placeholder="12-digit Aadhaar"
                                      className={`w-full px-2.5 py-2.5 border rounded-md text-sm font-mono bg-white focus:outline-none focus:ring-2 ${
                                        dupMatch
                                          ? 'border-rose-400 focus:ring-rose-500'
                                          : 'border-gray-200 focus:ring-blue-500'
                                      }`}
                                    />
                                    {dupMatch && (
                                      <p className="text-[10px] text-rose-600 font-semibold mt-0.5">
                                        Duplicate: {dupMatch.name}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-slate-400 pt-4">
                                    {householdHead.samagraId || '—'}
                                  </td>
                                  <td className="py-2 px-3">
                                    <select
                                      value={row.education}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          education: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                      <option value="">-- Select --</option>
                                      {EDUCATION_OPTIONS.map((ed) => (
                                        <option key={ed} value={ed}>
                                          {ed}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-3">
                                    <select
                                      value={row.occupation}
                                      onChange={(e) =>
                                        handleUpdateFamilyInlineRow(row.localKey, {
                                          occupation: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-2.5 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                      <option value="">-- Select --</option>
                                      {OCCUPATION_OPTIONS.map((occ) => (
                                        <option key={occ} value={occ}>
                                          {occ}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-3 text-right pt-3.5">
                                    <button
                                      type="button"
                                      disabled={familyInlineSubmitting}
                                      onClick={() => handleRemoveFamilyInlineRow(row.localKey)}
                                      className="px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded inline-flex items-center gap-1 whitespace-nowrap transition"
                                      title="Discard Row"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                      <span>Remove</span>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {familyInlineRows.length > 0 && (
                        <div className="px-6 py-3.5 border-t border-[#B8CDFA] bg-blue-50/40 space-y-2.5">
                          {familyInlineError && (
                            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                              <span>{familyInlineError}</span>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              disabled={familyInlineSubmitting}
                              onClick={() => handleAddFamilyInlineRow(selectedHouseholdId)}
                              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ Add Another Row</span>
                            </button>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={familyInlineSubmitting}
                                onClick={() => {
                                  setFamilyInlineRows([]);
                                  setFamilyInlineError(null);
                                }}
                                className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold whitespace-nowrap transition"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={familyInlineSubmitting}
                                onClick={() => void handleSaveFamilyInlineRows()}
                                className="px-5 py-1.5 rounded-lg bg-[#ACC9F8] hover:bg-[#97baf5] disabled:opacity-60 text-slate-900 border border-[#7ea8f0] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>
                                  {familyInlineSubmitting
                                    ? 'Saving...'
                                    : `Save ${familyInlineRows.length} Member${
                                        familyInlineRows.length === 1 ? '' : 's'
                                      } to Family`}
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* All Families Tabular Directory (1 Family = 1 Row) */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#E1E9FF] border-b border-[#B8CDFA] text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                          <th className="py-2.5 px-3 text-center">S.N.</th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('familyUniqueId')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Family Unique ID</span>
                              {renderSortIcon('familyUniqueId')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('totalMembers')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Total Members</span>
                              {renderSortIcon('totalMembers')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('name')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Head of Family</span>
                              {renderSortIcon('name')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('uniqueId')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Head Member ID</span>
                              {renderSortIcon('uniqueId')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">Family Members</th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('category')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Category</span>
                              {renderSortIcon('category')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">Mobile No.</th>
                          <th className="py-2.5 px-3">Samagra ID</th>
                          <th className="py-2.5 px-3">Organization</th>
                          <th className="py-2.5 px-3">Project</th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('stateName')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>State</span>
                              {renderSortIcon('stateName')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('districtName')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>District</span>
                              {renderSortIcon('districtName')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">Tehsil</th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('blockName')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Block</span>
                              {renderSortIcon('blockName')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('cluster')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Cluster</span>
                              {renderSortIcon('cluster')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('gramPanchayat')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Gram Panchayat</span>
                              {renderSortIcon('gramPanchayat')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSort('village')}
                              className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                            >
                              <span>Village</span>
                              {renderSortIcon('village')}
                            </button>
                          </th>
                          <th className="py-2.5 px-3">Hamlet / Tola</th>
                          <th className="py-2.5 px-3">PIN Code</th>
                          <th className="py-2.5 px-3 text-right">Actions</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-[#B8CDFA] text-xs">
                        {paginatedFamilyRows.length === 0 ? (
                          <tr>
                            <td colSpan={21} className="px-6 py-12 text-center">
                              <Home className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                              <p className="text-sm font-medium text-gray-600">
                                {beneficiaries.length === 0
                                  ? 'No families registered yet'
                                  : 'No families match the selected filters'}
                              </p>
                              <p className="text-xs text-gray-400 mt-1">
                                {beneficiaries.length === 0
                                  ? 'Use the Beneficiary Register form above to register families.'
                                  : 'Try adjusting your search or resetting the dropdown filters above.'}
                              </p>
                              {hasAnyFilter && (
                                <button
                                  type="button"
                                  onClick={handleClearAllFilters}
                                  className="mt-3 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition"
                                >
                                  Clear All Filters
                                </button>
                              )}
                            </td>
                          </tr>
                        ) : (
                          paginatedFamilyRows.map((fam, idx) => {
                            const serialNumber = startIndex + idx + 1;
                            const isSelected = selectedHouseholdId === fam.familyId;

                            return (
                              <tr
                                key={fam.familyId}
                                className={`border-b border-[#B8CDFA] whitespace-nowrap transition-colors ${
                                  isSelected
                                    ? 'bg-blue-50/80 hover:bg-blue-50'
                                    : 'hover:bg-slate-50/80'
                                }`}
                              >
                                <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500">
                                  {serialNumber}
                                </td>
                                <td className="py-2 px-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isSelected) {
                                        setSelectedHouseholdId('');
                                        setFamilyInlineRows([]);
                                        setFamilyInlineError(null);
                                      } else {
                                        openHouseholdInFamilyView(fam.familyId, false);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1 border font-mono text-[11px] px-2 py-0.5 rounded font-bold transition ${
                                      isSelected
                                        ? 'bg-blue-600 text-white border-blue-700'
                                        : 'bg-blue-50 hover:bg-blue-100 text-blue-900 border-blue-200'
                                    }`}
                                    title={
                                      isSelected
                                        ? 'Hide household member sheet'
                                        : 'Open household member sheet'
                                    }
                                  >
                                    <Home
                                      className={`w-3 h-3 shrink-0 ${
                                        isSelected ? 'text-white' : 'text-blue-700'
                                      }`}
                                    />
                                    <span>{fam.familyId}</span>
                                  </button>
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isSelected) {
                                        setSelectedHouseholdId('');
                                        setFamilyInlineRows([]);
                                        setFamilyInlineError(null);
                                      } else {
                                        openHouseholdInFamilyView(fam.familyId, false);
                                      }
                                    }}
                                    className="text-[11px] font-bold font-mono tabular-nums text-indigo-700 hover:text-indigo-900 underline inline-flex items-center gap-1"
                                    title="View all members of this household"
                                  >
                                    <span>
                                      {fam.totalMembers}{' '}
                                      {fam.totalMembers === 1 ? 'Member' : 'Members'}
                                    </span>
                                  </button>
                                </td>
                                <td className="py-2 px-3 font-semibold text-gray-900">
                                  <span className="inline-flex items-center gap-1">
                                    <Crown className="w-3 h-3 text-amber-600 shrink-0" />
                                    <span>{fam.headName}</span>
                                  </span>
                                </td>
                                <td className="py-2 px-3 font-mono text-[11px] font-bold text-emerald-900">
                                  {fam.headMemberId}
                                </td>
                                <td
                                  className="py-2 px-3 text-slate-700 max-w-[260px] truncate"
                                  title={fam.memberNamesSummary}
                                >
                                  {fam.memberNamesSummary || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-700">
                                  {fam.category || '—'}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-700">
                                  {fam.mobileNo || '—'}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-600">
                                  {fam.samagraId || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-700">
                                  {fam.organizationName || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-700">
                                  {fam.projectName || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-700">
                                  {fam.stateName || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-800 font-medium">
                                  {fam.districtName || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-700">
                                  {fam.tehsilName || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-800">
                                  {fam.blockName || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-700">
                                  {fam.cluster || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-700">
                                  {fam.gramPanchayat || '—'}
                                </td>
                                <td className="py-2 px-3 font-semibold text-slate-900">
                                  {fam.village || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-600">
                                  {fam.hamletTola || '—'}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-600">
                                  {fam.pinCode || '—'}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  <span className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isSelected) {
                                          setSelectedHouseholdId('');
                                          setFamilyInlineRows([]);
                                          setFamilyInlineError(null);
                                        } else {
                                          openHouseholdInFamilyView(fam.familyId, false);
                                        }
                                      }}
                                      className={`px-2 py-1 rounded text-[11px] font-semibold border inline-flex items-center gap-1 whitespace-nowrap transition ${
                                        isSelected
                                          ? 'bg-slate-800 text-white border-slate-800'
                                          : 'bg-white hover:bg-slate-100 text-slate-700 border-gray-200'
                                      }`}
                                      title={
                                        isSelected
                                          ? 'Close member sheet'
                                          : 'View all members of this family'
                                      }
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>{isSelected ? 'Hide' : 'Members'}</span>
                                    </button>
                                    {fam.canEditHousehold && (
                                      <button
                                        type="button"
                                        onClick={() => openHouseholdInFamilyView(fam.familyId, true)}
                                        className="px-2 py-1 bg-[#ACC9F8] hover:bg-[#97baf5] text-slate-900 border border-[#7ea8f0] rounded text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition"
                                        title={`Add member row to ${fam.familyId}`}
                                      >
                                        <UserPlus className="w-3 h-3" />
                                        <span>+ Add Member</span>
                                      </button>
                                    )}
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer for All Families View */}
                  <div className="px-6 py-3.5 border-t border-[#B8CDFA] bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600">
                      Showing{' '}
                      <span className="font-semibold text-slate-900 font-mono tabular-nums">
                        {totalEntries === 0 ? 0 : startIndex + 1}
                      </span>{' '}
                      to{' '}
                      <span className="font-semibold text-slate-900 font-mono tabular-nums">
                        {endIndex}
                      </span>{' '}
                      of{' '}
                      <span className="font-semibold text-slate-900 font-mono tabular-nums">
                        {totalEntries}
                      </span>{' '}
                      families · Page{' '}
                      <span className="font-semibold text-slate-900 font-mono tabular-nums">
                        {safePage}
                      </span>{' '}
                      of{' '}
                      <span className="font-semibold text-slate-900 font-mono tabular-nums">
                        {totalPages}
                      </span>
                      {` · ${filtered.length} total members`}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {totalPages > 1 && (
                        <div className="flex items-center gap-1.5 mr-1">
                          <label
                            htmlFor="family-jump-page"
                            className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
                          >
                            Go to Page:
                          </label>
                          <select
                            id="family-jump-page"
                            value={safePage}
                            onChange={(e) => handlePageChange(Number(e.target.value) || 1)}
                            className="px-2 py-1 border border-gray-200 rounded-lg text-xs font-mono bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          >
                            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                              <option key={p} value={p}>
                                Page {p}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => handlePageChange(1)}
                          className="p-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
                          title="First Page"
                          aria-label="First Page"
                        >
                          <ChevronsLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => handlePageChange(safePage - 1)}
                          className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1 transition"
                          title="Previous Page"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Prev</span>
                        </button>

                        {pageNumbers.map((item, idx) =>
                          item === 'ellipsis' ? (
                            <span
                              key={`fam-ellipsis-${idx}`}
                              className="px-1.5 text-xs text-slate-400 select-none"
                            >
                              ...
                            </span>
                          ) : (
                            <button
                              key={`fam-page-${item}`}
                              type="button"
                              onClick={() => handlePageChange(item)}
                              className={`min-w-[30px] h-7 px-2 rounded-lg text-xs font-semibold font-mono tabular-nums border transition ${
                                item === safePage
                                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                  : 'bg-white border-gray-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {item}
                            </button>
                          )
                        )}

                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => handlePageChange(safePage + 1)}
                          className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1 transition"
                          title="Next Page"
                        >
                          <span className="hidden sm:inline">Next</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => handlePageChange(totalPages)}
                          className="p-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
                          title="Last Page"
                          aria-label="Last Page"
                        >
                          <ChevronsRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* Delete Confirmation Modal with Math CAPTCHA */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleConfirmDelete();
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Confirm Beneficiary Deletion
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to permanently delete{' '}
                  <strong className="text-slate-900">{deleteTarget.name}</strong>
                  {deleteTarget.uniqueId ? (
                    <>
                      {' '}
                      (<span className="font-mono font-semibold">ID: {deleteTarget.uniqueId}</span>)
                    </>
                  ) : null}
                  {[
                    deleteTarget.village || deleteTarget.villageName,
                    deleteTarget.blockName,
                    deleteTarget.districtName,
                  ]
                    .filter(Boolean)
                    .length > 0 && (
                    <>
                      {' '}
                      from{' '}
                      {[
                        deleteTarget.village || deleteTarget.villageName,
                        deleteTarget.blockName,
                        deleteTarget.districtName,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </>
                  )}
                  ? This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Math CAPTCHA Box */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="beneficiary-delete-math-captcha-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Solve Math CAPTCHA to unlock Delete
                </label>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={() => {
                    setDeleteCaptcha(generateDeleteMathCaptcha());
                    setDeleteCaptchaInput('');
                    setDeleteCaptchaError(null);
                  }}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1 transition"
                  title="Generate a new math question"
                >
                  <RefreshCw className="w-3 h-3" />
                  New Question
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-sm font-bold text-slate-900 tracking-wider select-none whitespace-nowrap">
                  {deleteCaptcha.expression} = ?
                </div>
                <input
                  id="beneficiary-delete-math-captcha-input"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  autoComplete="off"
                  disabled={Boolean(deletingId)}
                  value={deleteCaptchaInput}
                  onChange={(e) => {
                    setDeleteCaptchaInput(e.target.value);
                    if (deleteCaptchaError) setDeleteCaptchaError(null);
                  }}
                  placeholder="Enter answer"
                  className={`flex-1 px-3 py-2 border rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 ${
                    deleteCaptchaInput.trim() === ''
                      ? 'border-slate-300 focus:ring-blue-500'
                      : isDeleteCaptchaSolved
                        ? 'border-emerald-400 text-emerald-800 focus:ring-emerald-500'
                        : 'border-rose-300 text-rose-800 focus:ring-rose-500'
                  }`}
                />
              </div>

              {deleteCaptchaInput.trim() !== '' && isDeleteCaptchaSolved && (
                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  CAPTCHA verified — you can proceed with deletion.
                </p>
              )}
              {deleteCaptchaError && (
                <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {deleteCaptchaError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(deletingId) || !isDeleteCaptchaSolved}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingId ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <RecordDetailModal
        isOpen={Boolean(viewRecord)}
        title={viewRecord ? `Beneficiary: ${viewRecord.name}` : ''}
        subtitle={
          viewRecord
            ? `Member ID #${viewRecord.uniqueId} · Family ${resolveBeneficiaryFamilyUniqueId(viewRecord)} · ${viewRecord.village || viewRecord.villageName || ''}`
            : ''
        }
        record={viewRecord}
        onClose={() => setViewRecord(null)}
        onEdit={
          viewRecord && canEditRecordForProfile(profile, viewRecord)
            ? () => {
                handleEdit(viewRecord);
              }
            : undefined
        }
        extraContent={
          viewRecord ? (
            <BeneficiaryDocumentsPanel
              beneficiaryId={viewRecord.id}
              canModify={canEditRecordForProfile(profile, viewRecord)}
            />
          ) : undefined
        }
      />
    </div>
  );
}
