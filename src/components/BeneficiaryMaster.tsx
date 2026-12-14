/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Beneficiary, VillageType } from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { canEditRecordForProfile } from '../lib/roles';
import {
  buildCombinationUniqueIdPrefix,
  computeNextCombinationUniqueId,
  getMissingGeoFieldsForUniqueId,
  validateBeneficiaryCombinationUniqueId,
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
import {
  UserPlus,
  Search,
  Users,
  Trash2,
  Edit2,
  Download,
  Check,
  MapPin,
  Phone,
  FileText,
  Eye,
  Hash,
  Lock,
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
} from 'lucide-react';

interface BeneficiaryMasterProps {
  beneficiaries: Beneficiary[];
  allBeneficiaries?: Beneficiary[];
  onAdd: (b: Beneficiary) => boolean | void | Promise<boolean | void>;
  onUpdate: (b: Beneficiary) => boolean | void | Promise<boolean | void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Beneficiary | null;
  onClearExternalEdit?: () => void;
}

const BENEFICIARY_CATEGORIES = BENEFICIARY_CATEGORY_OPTIONS;

const MAX_PAGE_SIZE = 200;
const PAGE_SIZE_OPTIONS = [25, 50, 100, 150, 200] as const;

type SortKey =
  | 'default'
  | 'uniqueId'
  | 'name'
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
  const [uniqueId, setUniqueId] = useState('');
  const [name, setName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [village, setVillage] = useState<VillageType>('');
  const [cluster, setCluster] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [hamletTola, setHamletTola] = useState('');
  const [headOfHH, setHeadOfHH] = useState<'Yes' | 'No' | ''>('');
  const [category, setCategory] = useState('');

  // Directory Search, Dropdown Selection Filters, Sorting & Pagination State
  const [searchTerm, setSearchTerm] = useState('');
  const [showDropdownFilters, setShowDropdownFilters] = useState(true);
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState<string>('All');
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

  const nextCombinationUniqueId = useMemo(
    () =>
      computeNextCombinationUniqueId(
        beneficiaryPool,
        geoForUniqueId,
        isEditing ? editId : null
      ),
    [beneficiaryPool, geoForUniqueId, isEditing, editId]
  );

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
    return validateBeneficiaryCombinationUniqueId(activeUniqueId, geoForUniqueId);
  }, [isEditing, uniqueId, nextCombinationUniqueId, originalEditUniqueId, geoForUniqueId]);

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

  // Keep combination Unique ID synchronized when creating a new beneficiary
  useEffect(() => {
    if (!isEditing) {
      setUniqueId(nextCombinationUniqueId);
    }
  }, [isEditing, nextCombinationUniqueId]);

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
    setUniqueId('');
    setName('');
    setFatherHusbandName('');
    setGender('');
    setVillage('');
    setCluster('');
    setGramPanchayat('');
    setAadhaarNo('');
    setMobileNo('');
    setHamletTola('');
    setHeadOfHH('');
    setCategory('');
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
    setUniqueId('');
    setName('');
    setFatherHusbandName('');
    setGender('');
    setAadhaarNo('');
    setMobileNo('');
    setHamletTola('');
    setHeadOfHH('');
    setCategory('');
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
    setUniqueId(b.uniqueId);
    setName(b.name);
    setFatherHusbandName(b.fatherHusbandName);
    setGender(b.gender);
    setVillage(resolvedGeo.villageName || recordVillage);
    setCluster(resolvedGeo.clusterName || b.cluster);
    setGramPanchayat(resolvedGeo.gramPanchayat || b.gramPanchayat);
    setAadhaarNo(b.aadhaarNo || '');
    setMobileNo(b.mobileNo || '');
    setHamletTola(b.hamletTola || '');
    setHeadOfHH(b.headOfHH || '');
    setCategory(normalizeLinkedCategory(b.category || ''));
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
    const resolvedUniqueId = (
      isEditing ? uniqueId.trim() : nextCombinationUniqueId.trim()
    ).toUpperCase();
    const resolvedVillage = (village || geo.villageName || '').trim();

    if (
      !isEditing ||
      (originalEditUniqueId && resolvedUniqueId !== originalEditUniqueId.trim().toUpperCase())
    ) {
      const comboError = validateBeneficiaryCombinationUniqueId(
        resolvedUniqueId,
        geoForUniqueId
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

    if (duplicateUniqueIdMatch) {
      reportFormError(
        `A beneficiary with Unique ID ${resolvedUniqueId} already exists (${duplicateUniqueIdMatch.name}).`
      );
      return;
    }

    setFormError(null);
    const beneficiaryData: Beneficiary = {
      id: isEditing && editId ? editId : generateId(),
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
      uniqueId: resolvedUniqueId,
      name: name.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      village: resolvedVillage,
      cluster: (cluster || geo.clusterName || '').trim(),
      gramPanchayat: (gramPanchayat || geo.gramPanchayat || '').trim(),
      aadhaarNo: cleanAadhaar || undefined,
      mobileNo: cleanMobile || undefined,
      hamletTola: hamletTola.trim() || undefined,
      headOfHH: headOfHH || undefined,
      category: normalizeLinkedCategory(category) || undefined,
      createdAt:
        isEditing && editId
          ? beneficiaries.find((b) => b.id === editId)?.createdAt ||
            new Date().toISOString()
          : new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      const result = isEditing
        ? await onUpdate(beneficiaryData)
        : await onAdd(beneficiaryData);
      if (result !== false) {
        if (isEditing) {
          resetForm();
        } else {
          resetFarmerFieldsKeepLocation();
        }
      } else {
        reportFormError(
          'Beneficiary entry could not be saved. Please check the alert banner above for permission or validation details.'
        );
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
      if (selectedBeneficiaryId !== 'All' && b.id !== selectedBeneficiaryId) {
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
      if (headOfHHFilter !== 'All' && (b.headOfHH || '') !== headOfHHFilter) {
        return false;
      }

      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.uniqueId.toLowerCase().includes(q) ||
        (b.fatherHusbandName && b.fatherHusbandName.toLowerCase().includes(q)) ||
        (b.mobileNo && b.mobileNo.includes(q)) ||
        (b.aadhaarNo && b.aadhaarNo.includes(q)) ||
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

  // Sorted Beneficiaries
  const sortedFiltered = useMemo(() => {
    if (sortKey === 'default') return filtered;
    const copy = [...filtered];
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      const getVal = (item: Beneficiary): string => {
        switch (sortKey) {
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
  const totalEntries = sortedFiltered.length;
  const totalPages = Math.max(1, Math.ceil(totalEntries / effectivePageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * effectivePageSize;
  const endIndex = Math.min(startIndex + effectivePageSize, totalEntries);

  const paginatedRows = useMemo(
    () => sortedFiltered.slice(startIndex, endIndex),
    [sortedFiltered, startIndex, endIndex]
  );

  // Reset to page 1 when filters or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    selectedBeneficiaryId,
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
                stateName: true,
                districtName: true,
                blockName: true,
                villageName: true,
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                    <Hash className="w-3 h-3 text-emerald-600" />
                    Beneficiary Unique ID <span className="text-red-500">*</span>
                  </label>
                  {isEditing &&
                    expectedUniqueIdPrefix &&
                    uniqueId.trim().toUpperCase() !==
                      nextCombinationUniqueId.trim().toUpperCase() &&
                    (!expectedUniqueIdPrefix ||
                      !uniqueId.trim().toUpperCase().startsWith(`${expectedUniqueIdPrefix}-`)) && (
                      <button
                        type="button"
                        onClick={() => setUniqueId(nextCombinationUniqueId)}
                        className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 underline"
                      >
                        Generate Combination ID
                      </button>
                    )}
                </div>
                <input
                  type="text"
                  value={isEditing ? uniqueId : nextCombinationUniqueId}
                  readOnly
                  placeholder="Select State, District, Block & Village (e.g. MP-MAN-BIC-SUK-0001)"
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-mono font-bold cursor-not-allowed ${
                    duplicateUniqueIdMatch ||
                    (!isEditing && missingGeoForUniqueId.length > 0) ||
                    uniqueIdValidationError
                      ? 'border-amber-300 bg-amber-50/70 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  }`}
                  title="Auto-generated from State, District, Block, Village and 0001 sequence"
                />
                {duplicateUniqueIdMatch ? (
                  <p className="text-[10px] text-rose-600 font-semibold mt-0.5">
                    Duplicate Unique ID: already assigned to {duplicateUniqueIdMatch.name}.
                  </p>
                ) : !isEditing && missingGeoForUniqueId.length > 0 ? (
                  <p className="text-[10px] text-amber-700 font-medium mt-0.5">
                    Select {missingGeoForUniqueId.join(', ')} above to generate Unique ID.
                  </p>
                ) : uniqueIdValidationError ? (
                  <p className="text-[10px] text-rose-600 font-medium mt-0.5">
                    {uniqueIdValidationError}
                  </p>
                ) : expectedUniqueIdPrefix ? (
                  <p className="text-[10px] text-emerald-700 font-medium mt-0.5">
                    Valid combination ID ({expectedUniqueIdPrefix}-0001 series)
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Auto-generated from State, District, Block, Village + 0001 sequence
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Beneficiary Name with Surname <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Beneficiary Name with Surname"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Father/Husband Name
                </label>
                <input
                  type="text"
                  value={fatherHusbandName}
                  onChange={(e) => setFatherHusbandName(e.target.value)}
                  placeholder="Father or Husband's Name"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Gender <span className="text-red-500">*</span>
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other' | '')}
                  required
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select Gender --</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Head of Household?
                </label>
                <select
                  value={headOfHH}
                  onChange={(e) => setHeadOfHH(e.target.value as 'Yes' | 'No' | '')}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select --</option>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select Category --</option>
                  {BENEFICIARY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Aadhaar Number
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={aadhaarNo}
                  onChange={(e) =>
                    setAadhaarNo(e.target.value.replace(/\D/g, '').slice(0, 12))
                  }
                  minLength={12}
                  maxLength={12}
                  pattern="\d{12}"
                  title="Aadhaar Number must be exactly 12 digits"
                  placeholder="12-digit Aadhaar Number"
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 ${
                    duplicateAadhaarMatch || (aadhaarNo.length > 0 && aadhaarNo.length !== 12)
                      ? 'border-rose-400 focus:ring-rose-500'
                      : 'border-gray-200 focus:ring-emerald-500'
                  }`}
                />
                {duplicateAadhaarMatch ? (
                  <p className="text-[10px] mt-0.5 font-semibold text-rose-600">
                    Already registered: {duplicateAadhaarMatch.name} (ID #
                    {duplicateAadhaarMatch.uniqueId}
                    {duplicateAadhaarMatch.village ? `, ${duplicateAadhaarMatch.village}` : ''})
                  </p>
                ) : (
                  aadhaarNo.length > 0 && (
                    <p
                      className={`text-[10px] mt-0.5 font-medium ${
                        aadhaarNo.length === 12 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {aadhaarNo.length === 12
                        ? 'Valid 12-digit Aadhaar Number'
                        : `Enter 12 digits (${aadhaarNo.length}/12)`}
                    </p>
                  )
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={mobileNo}
                  onChange={(e) =>
                    setMobileNo(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  minLength={10}
                  maxLength={10}
                  pattern="\d{10}"
                  title="Mobile Number must be exactly 10 digits"
                  placeholder="10-digit Mobile No."
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 ${
                    mobileNo.length > 0 && mobileNo.length !== 10
                      ? 'border-rose-300 focus:ring-rose-500'
                      : 'border-gray-200 focus:ring-emerald-500'
                  }`}
                />
                {mobileNo.length > 0 && (
                  <p
                    className={`text-[10px] mt-0.5 font-medium ${
                      mobileNo.length === 10 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {mobileNo.length === 10
                      ? 'Valid 10-digit Mobile Number'
                      : `Enter 10 digits (${mobileNo.length}/10)`}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Hamlet / Tola
                </label>
                <input
                  type="text"
                  value={hamletTola}
                  onChange={(e) => setHamletTola(e.target.value)}
                  placeholder="e.g., Patel Tola, Purana Ward"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="pt-2 flex flex-wrap justify-end gap-3">
              {isEditing && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-5 py-2 border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg text-sm font-semibold transition"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {submitting
                  ? 'Saving...'
                  : isEditing
                    ? 'Update Beneficiary'
                    : 'Register Farmer'}
              </button>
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
                    Beneficiary Register Entries
                  </h2>
                  <span className="bg-white/90 text-emerald-800 border border-emerald-200 text-xs font-semibold px-2.5 py-0.5 rounded-full font-mono tabular-nums">
                    {totalEntries} {totalEntries === 1 ? 'entry' : 'entries'}
                    {hasAnyFilter && totalEntries !== beneficiaries.length
                      ? ` of ${beneficiaries.length}`
                      : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-700 mt-0.5">
                  Showing{' '}
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {totalEntries === 0 ? 0 : startIndex + 1}–{endIndex}
                  </span>{' '}
                  of{' '}
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {totalEntries}
                  </span>{' '}
                  entries (Max {MAX_PAGE_SIZE} per page)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hideEntryForm && onShowEntryForm && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Register Beneficiary</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowDropdownFilters((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition ${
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
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-gray-200 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              )}

              <button
                type="button"
                onClick={onExportCSV}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Search & Page-Size Bar */}
          <div className="px-6 py-3.5 border-b border-[#B8CDFA] bg-white flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search by Name, Unique ID, Father/Husband, Aadhaar, Mobile, Village..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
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
                  className={`px-2.5 py-1.5 border rounded-lg text-xs max-w-[260px] focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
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

          {/* Dropdown Selection Filters Panel (Strict 1-Sided Hierarchy: Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> GP -> Village) */}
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

          {/* Full-Width Paginated Beneficiaries Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#E1E9FF] border-b border-[#B8CDFA] text-[11px] font-semibold text-slate-900">
                  <th className="py-2.5 px-3 text-center w-14">S.N.</th>
                  <th className="py-2.5 px-3 min-w-[165px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('uniqueId')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Unique ID</span>
                      {renderSortIcon('uniqueId')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[175px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Beneficiary Name</span>
                      {renderSortIcon('name')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[155px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('fatherHusbandName')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Father / Husband</span>
                      {renderSortIcon('fatherHusbandName')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[95px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('gender')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Gender</span>
                      {renderSortIcon('gender')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[145px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('category')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Category</span>
                      {renderSortIcon('category')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[145px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('districtName')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>State / District</span>
                      {renderSortIcon('districtName')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[130px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('blockName')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Block / Tehsil</span>
                      {renderSortIcon('blockName')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[145px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('cluster')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Cluster / GP</span>
                      {renderSortIcon('cluster')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[140px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('village')}
                      className="inline-flex items-center gap-1 hover:text-blue-700 transition"
                    >
                      <span>Village</span>
                      {renderSortIcon('village')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[145px]">Mobile / Aadhaar</th>
                  <th className="py-2.5 px-3 text-right w-28">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#B8CDFA] text-xs">
                {paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="px-6 py-12 text-center">
                      <Users className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                      <p className="text-sm font-medium text-gray-600">
                        {beneficiaries.length === 0
                          ? 'No beneficiaries registered yet'
                          : 'No beneficiaries match the selected filters'}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        {beneficiaries.length === 0
                          ? 'Use the Beneficiary Register form above to register farmers.'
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

                    return (
                      <tr
                        key={b.id}
                        className={`border-b border-[#B8CDFA] transition-colors ${
                          isEditing && editId === b.id
                            ? 'bg-emerald-50/70 hover:bg-emerald-50'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-400">
                          {serialNumber}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-block bg-emerald-100 text-emerald-900 font-mono text-[11px] px-2 py-0.5 rounded font-bold">
                            {b.uniqueId}
                          </span>
                          {b.samagraId && b.samagraId.trim() && (
                            <div className="text-[10px] font-mono text-slate-600 mt-0.5">
                              Samagra: {b.samagraId.trim()}
                            </div>
                          )}
                          {b.projectName && (
                            <div
                              className="text-[10px] text-blue-700 font-medium mt-0.5 truncate max-w-[165px]"
                              title={b.projectName}
                            >
                              {b.projectName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-gray-900">{b.name?.trim() || '—'}</div>
                          {b.headOfHH && (
                            <span
                              className={`inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                b.headOfHH === 'Yes'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              HoHH: {b.headOfHH}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {b.fatherHusbandName?.trim() || '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                              b.gender === 'Female'
                                ? 'bg-pink-50 text-pink-700 border border-pink-200'
                                : b.gender === 'Male'
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {b.gender?.trim() || '—'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          <span className="line-clamp-2" title={b.category || ''}>
                            {b.category?.trim() || '—'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800">
                            {b.districtName?.trim() || '—'}
                          </div>
                          {b.stateName?.trim() && (
                            <div className="text-[10px] text-slate-500">{b.stateName.trim()}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800">
                            {b.blockName?.trim() || '—'}
                          </div>
                          {b.tehsilName?.trim() && (
                            <div className="text-[10px] text-slate-500">
                              Teh: {b.tehsilName.trim()}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-800">{rowCluster.trim() || '—'}</div>
                          {b.gramPanchayat?.trim() && (
                            <div className="text-[10px] text-slate-500">
                              GP: {b.gramPanchayat.trim()}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>{rowVillage.trim() || '—'}</span>
                          </div>
                          {b.hamletTola?.trim() && (
                            <div className="text-[10px] text-slate-500 pl-4">
                              Tola: {b.hamletTola.trim()}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {b.mobileNo?.trim() ? (
                            <div className="flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{b.mobileNo.trim()}</span>
                            </div>
                          ) : (
                            <div className="text-slate-400">—</div>
                          )}
                          {b.aadhaarNo?.trim() && (
                            <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">
                              <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{b.aadhaarNo.trim()}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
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
                                className="p-1.5 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 disabled:opacity-50 rounded transition"
                                title="Delete Beneficiary (requires Math CAPTCHA)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Go to Page Dropdown */}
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
            ? `Unique ID #${viewRecord.uniqueId} · ${viewRecord.village || viewRecord.villageName || ''}`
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
